/**
 * internet-gratuito/descarga-trozos — un archivo grande baja a trozos por varias neuronas a la vez (INT1222-K · 2026-12-24).
 * Contrato: `architecture/internet-gratuito-malla-1222.md` §2.6. Sin DOM: se inyecta cómo se pide.
 *
 * La primera petición sale como siempre. Si el sitio deja pedir partes y el archivo es grande, las demás neuronas bajan
 * lo que viene detrás. Quien lee recibe una respuesta normal, seguida y en orden. Si una neurona se va, su parte la
 * retoma otra donde se quedó: tampoco con una sola se empieza de nuevo.
 */

import { marcarTrabajo, terminarTrabajo } from "@/lib/actualizaciones/trabajo-en-marcha";

const MB = 1024 * 1024;
let numero = 0;
/** Por debajo no compensa: abrir otra conexión cuesta casi lo mismo que bajarlo. */
export const MINIMO_BYTES = 4 * MB;
const TROZO_MIN = MB;
const TROZO_MAX = 6 * MB;
/** Al acabar se reparte lo que queda, pero no en partes más pequeñas que esto. */
const TROZO_FINAL = 0.75 * MB;
/** Lo que debería durar un trozo: abrir cada conexión cuesta entre medio segundo y uno. */
const TROZO_SEGUNDOS = 10;
const MAX_A_LA_VEZ = 4;
/** PSP0102F · a quien tardaría más que esto en acabar su parte se le quita lo de detrás si otra neurona baja el doble de rápido. */
const LENTA_MS = 20_000;
/** Antes de medir tanto no se sabe si es lenta o si acaba de conectar. */
const MEDIR_MS = 8_000;
/** Por menos de esto no compensa abrir otra conexión. */
const QUITAR_MIN = 128 * 1024;
/** Bajado y sin recoger por quien lee. */
const MAX_ADELANTO = 24 * MB;
/** Sin avanzar tanto tiempo desde el primer fallo, se da por cortada. */
const PACIENCIA_MS = 45_000;
const PLAZO_QUIETO_MS = 25_000;

export type Pedir = (url: string, init: RequestInit & { cuerpo?: ArrayBuffer | null }, trozo?: boolean) => Promise<Response>;

export interface EstadoDescarga {
  url: string;
  total: number;
  recibidos: number;
  /** Conexiones que están bajando ahora. */
  aLaVez: number;
}

interface Tramo {
  desde: number;
  hasta: number;
  /** Hasta dónde ha llegado. */
  pos: number;
  piezas: Uint8Array[];
  /** El sitio ya contestó con esta parte. */
  firme: boolean;
  /** Cuándo se encargó, y si alguien la está bajando. */
  t0: number;
  viva: boolean;
}

/** `bytes 10-19/200` → `{ desde: 10, total: 200 }`. */
export function leerContentRange(v: string | null): { desde: number; total: number } | null {
  const m = /^bytes (\d+)-\d+\/(\d+)$/i.exec(v ?? "");
  return m ? { desde: Number(m[1]), total: Number(m[2]) } : null;
}

/** ¿Se puede pedir por partes? Hace falta algo que diga que el archivo sigue siendo el mismo entre una parte y otra. */
export function divisible(metodo: string, pedido: Headers, r: Response): { total: number; sello: "etag" | "last-modified" } | null {
  const total = Number(r.headers.get("content-length") ?? NaN);
  const sello = r.headers.has("etag") ? "etag" : "last-modified";
  const vale = metodo === "GET" && r.status === 200 && r.body && !pedido.has("range") && Number.isInteger(total) && total >= MINIMO_BYTES && /\bbytes\b/i.test(r.headers.get("accept-ranges") ?? "") && r.headers.get(sello);
  return vale ? { total, sello } : null;
}

export interface OpcionesTrozos {
  /** Cuántas neuronas pueden bajar a la vez de ese sitio ahora mismo. Se vuelve a mirar en cada trozo. */
  caminos: (host: string, puerto: number) => number;
  /** Lo que la persona decidió sobre las descargas de ese sitio: seguir, esperar a que conteste, o parar. */
  permiso?: (host: string) => "si" | "espera" | "no";
  alCambio?: (e: EstadoDescarga) => void;
  ahora?: () => number;
  esperar?: (ms: number) => Promise<void>;
}

/** Envuelve `pedir`: lo grande que se pueda partir baja por varias neuronas; lo demás pasa tal cual. */
export function pedirATrozos(pedir: Pedir, op: OpcionesTrozos): Pedir {
  return async (url, init) => {
    const corte = new AbortController();
    const cortar = (): void => corte.abort(init.signal?.reason);
    if (init.signal?.aborted) cortar();
    init.signal?.addEventListener("abort", cortar, { once: true });
    const pedido = new Headers(init.headers);
    const r = await pedir(url, { ...init, signal: corte.signal });
    const d = divisible((init.method ?? "GET").toUpperCase(), pedido, r);
    if (!d) return r;
    const h = new Headers(r.headers);
    const cuerpo = bajar({ url, pedido, primera: r, total: d.total, sello: d.sello, pedir, corte, op });
    return new Response(cuerpo, { status: 200, statusText: r.statusText, headers: h });
  };
}

function bajar(x: { url: string; pedido: Headers; primera: Response; total: number; sello: string; pedir: Pedir; corte: AbortController; op: OpcionesTrozos }): ReadableStream<Uint8Array> {
  const { url, total, pedir, corte, op } = x;
  const marca = x.primera.headers.get(x.sello) as string;
  const ahora = op.ahora ?? (() => Date.now());
  const esperar = op.esperar ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  /** Por orden de posición. Los ya leídos salen de la lista. */
  const tramos: Tramo[] = [];
  /** Partes que alguien dejó a medias. */
  const sueltos: Array<{ desde: number; hasta: number }> = [];
  let siguiente = 0;
  let leido = 0;
  let recibidos = 0;
  let trabajando = 0;
  let conectadas = 0;
  let fallaDesde: number | null = null;
  let noSePuede = false;
  /** Lo más rápido que ha ido una conexión, en bytes por ms. */
  let mejor = 0;
  let fin: { error?: unknown } | null = null;
  let avisos: Array<() => void> = [];

  const { hostname, port, protocol } = new URL(url);
  const cuantas = (): number => Math.max(1, Math.min(MAX_A_LA_VEZ, op.caminos(hostname, Number(port) || (protocol === "http:" ? 80 : 443))));
  const permiso = (): "si" | "espera" | "no" => op.permiso?.(hostname) ?? "si";
  const cambio = (): void => {
    for (const f of avisos.splice(0)) f();
  };
  const proximoCambio = (): Promise<void> => new Promise((r) => avisos.push(r));
  const contar = (): void => op.alCambio?.({ url, total, recibidos, aLaVez: conectadas });
  const acabar = (error?: unknown): void => {
    if (fin) return;
    fin = { error };
    corte.abort(error);
    cambio();
  };
  corte.signal.addEventListener("abort", () => acabar(corte.signal.reason ?? new DOMException("Cancelada", "AbortError")), { once: true });

  const anotar = (desde: number, hasta: number, firme: boolean): Tramo => {
    const t: Tramo = { desde, hasta, pos: desde, piezas: [], firme, t0: ahora(), viva: true };
    const i = tramos.findIndex((o) => o.desde > desde);
    tramos.splice(i < 0 ? tramos.length : i, 0, t);
    return t;
  };
  /**
   * PSP0102F · una parte en manos de una neurona mucho más lenta que otra. Mientras quede archivo por repartir solo
   * importa la que toca leer: frena todo lo que ya llegó detrás. Al final importa cualquiera.
   */
  const lenta = (): { t: Tramo; corte: number } | null => {
    for (const t of siguiente < total ? tramos.slice(0, 1) : tramos) {
      const ms = ahora() - t.t0;
      if (!t.viva || ms < MEDIR_MS) continue;
      const ritmo = (t.pos - t.desde) / ms;
      if (ritmo * 2 >= mejor || t.hasta - t.pos <= ritmo * LENTA_MS) continue;
      const corte = t.pos + Math.floor(ritmo * MEDIR_MS); // se queda con lo que ya tiene de camino
      if (t.hasta - corte >= QUITAR_MIN) return { t, corte };
    }
    return null;
  };
  /** La siguiente parte sin dueño. `null`: no queda ninguna. Quien ya baja seguido (`firme`) no le quita nada a nadie. */
  const tomar = (tam: number, firme = false): Tramo | null => {
    const s = sueltos.shift();
    if (s) return anotar(s.desde, s.hasta, firme);
    const l = firme ? null : lenta();
    if (l) {
      const hasta = l.t.hasta;
      l.t.hasta = l.corte;
      return anotar(l.corte, hasta, false);
    }
    if (siguiente >= total) return null;
    const desde = siguiente;
    const resta = total - desde;
    // Al final, a partes iguales: que nadie se quede con lo último mientras los demás ya no tienen nada que hacer.
    const parte = Math.min(tam, Math.max(TROZO_FINAL, Math.ceil(resta / cuantas())));
    siguiente = resta - parte < TROZO_FINAL ? total : desde + parte;
    return anotar(desde, siguiente, firme);
  };
  const soltar = (t: Tramo): void => {
    if (t.pos < t.hasta) {
      sueltos.push({ desde: t.pos, hasta: t.hasta });
      sueltos.sort((a, b) => a.desde - b.desde);
    }
    // Lo que sí llegó se queda: solo falta el resto.
    t.hasta = t.pos;
    t.viva = false;
    const i = tramos.indexOf(t);
    if (t.pos === t.desde && i >= 0) tramos.splice(i, 1);
    cambio();
  };
  /** Quien va muy por delante espera a que se recoja lo suyo; la parte que toca leer no espera nunca. */
  const sitio = async (t: Tramo): Promise<void> => {
    while (!fin && t.pos > leido && recibidos - leido > MAX_ADELANTO) await proximoCambio();
  };

  const tamano = (bytes: number, ms: number): number => Math.max(TROZO_MIN, Math.min(TROZO_MAX, Math.round((bytes / Math.max(ms, 1)) * 1000 * TROZO_SEGUNDOS)));

  /** Llena un tramo con lo que va llegando. Sale cuando está completo; lanza si la conexión se cae o se queda quieta. */
  async function llenar(t: Tramo, lector: ReadableStreamDefaultReader<Uint8Array>, resto: { b: Uint8Array | null }): Promise<void> {
    while (t.pos < t.hasta) {
      await sitio(t);
      if (fin) throw new Error("fin");
      let b = resto.b;
      resto.b = null;
      if (!b) {
        const lectura = lector.read();
        for (;;) {
          let reloj: ReturnType<typeof setTimeout> | undefined;
          const quieta = new Promise<null>((r) => (reloj = setTimeout(r, PLAZO_QUIETO_MS, null)));
          const r = await Promise.race([lectura, quieta]).finally(() => clearTimeout(reloj));
          if (r?.done || (!r && permiso() !== "espera")) throw new Error(r ? "cortada" : "quieta");
          if (!r) continue; // en pausa: no es que se haya caído
          b = r.value as Uint8Array;
          break;
        }
      }
      const cabe = t.hasta - t.pos;
      if (b.length > cabe) {
        resto.b = b.subarray(cabe);
        b = b.subarray(0, cabe);
      }
      if (!b.length) continue;
      t.piezas.push(b);
      t.pos += b.length;
      recibidos += b.length;
      fallaDesde = null;
      contar();
      cambio();
    }
    t.viva = false;
    mejor = Math.max(mejor, (t.pos - t.desde) / Math.max(ahora() - t.t0, 1));
  }

  /** La primera conexión trae el archivo entero: sigue mientras nadie se haya quedado con lo que viene justo detrás. */
  async function primera(): Promise<void> {
    const lector = (x.primera.body as ReadableStream<Uint8Array>).getReader();
    const resto = { b: null as Uint8Array | null };
    let t = tomar(TROZO_MIN, true) as Tramo;
    conectadas++;
    try {
      const t0 = ahora();
      for (;;) {
        await llenar(t, lector, resto);
        const aqui = t.hasta;
        // Si quien se quedó con lo de detrás aún no tiene respuesta del sitio, puede volver a quedar libre.
        for (;;) {
          const detras = tramos.find((o) => o.desde === aqui && o !== t);
          if (fin || !detras || detras.firme) break;
          await proximoCambio();
        }
        const libre = sueltos.length ? sueltos[0].desde === aqui : siguiente === aqui && aqui < total;
        if (fin || !libre) return;
        t = tomar(tamano(recibidos, ahora() - t0), true) as Tramo;
      }
    } catch {
      soltar(t);
    } finally {
      conectadas--;
      void lector.cancel().catch(() => undefined);
    }
  }

  /** Una conexión por trozo, y cada una puede salir por otra neurona. */
  async function ayudante(): Promise<void> {
    let tam = TROZO_MIN;
    let fallos = 0;
    while (!fin && !noSePuede && !agotada() && permiso() === "si" && trabajando <= cuantas()) {
      const t = tomar(tam);
      if (!t) return;
      const t0 = ahora();
      let lector: ReadableStreamDefaultReader<Uint8Array> | null = null;
      let conectada = false;
      try {
        await sitio(t);
        const h = new Headers(x.pedido);
        h.set("range", `bytes=${t.desde}-${t.hasta - 1}`);
        if (!/^W\//.test(marca)) h.set("if-range", marca);
        const r = await pedir(url, { method: "GET", headers: h, signal: corte.signal }, true);
        const cr = leerContentRange(r.headers.get("content-range"));
        lector = r.body?.getReader() ?? null;
        if (r.status !== 206 || !lector || cr?.desde !== t.desde || cr.total !== total) {
          // El sitio no da partes de verdad (o el archivo cambió): sigue solo la primera conexión.
          if (r.status < 500 && r.status !== 429) noSePuede = true;
          throw new Error("sin-partes");
        }
        const otra = r.headers.get(x.sello);
        if (otra && otra !== marca) return acabar(new TypeError("El archivo cambió mientras se bajaba"));
        t.firme = true;
        conectada = true;
        conectadas++;
        contar();
        cambio();
        await llenar(t, lector, { b: null });
        tam = tamano(t.hasta - t.desde, ahora() - t0);
        fallos = 0;
      } catch {
        soltar(t);
        fallaDesde ??= ahora();
        if (fin || noSePuede) return;
        await esperar(Math.min(300 * 2 ** fallos++, 5_000));
      } finally {
        if (conectada) conectadas--;
        void lector?.cancel().catch(() => undefined);
      }
    }
  }

  const agotada = (): boolean => fallaDesde !== null && ahora() - fallaDesde > PACIENCIA_MS;
  const quedan = (): boolean => sueltos.length > 0 || siguiente < total;
  function lanzar(que: () => Promise<void>): void {
    trabajando++;
    void que().finally(() => {
      trabajando--;
      repartir();
      cambio();
    });
  }
  /** Pone a trabajar a quien falte. Si ya no trabaja nadie y falta algo, se acabó. */
  function repartir(): void {
    if (fin) return;
    const p = permiso();
    while (p === "si" && !noSePuede && !agotada() && trabajando < cuantas() && (quedan() || lenta())) lanzar(ayudante);
    if (!trabajando && quedan() && p !== "espera") acabar(new TypeError("Se cortó la descarga"));
  }

  lanzar(primera);
  repartir();
  // Puede llegar otra neurona a mitad de descarga.
  const trabajo = `descarga:${++numero}`; // PSP0102A: un cambio de versión web la cortaría
  const contarla = (): void => {
    if (permiso() !== "espera") marcarTrabajo(trabajo, 10_000);
  };
  contarla();
  const mirar = setInterval(() => {
    contarla();
    repartir();
  }, 2_000);
  const dejarDeMirar = (): void => {
    clearInterval(mirar);
    terminarTrabajo(trabajo);
  };

  return new ReadableStream<Uint8Array>(
    {
      async pull(c) {
        for (;;) {
          const t = tramos[0];
          const b = t && t.desde <= leido ? t.piezas.shift() : undefined;
          if (b) {
            leido += b.length;
            c.enqueue(b);
            cambio();
            return;
          }
          if (t && t.pos === t.hasta && leido === t.hasta) {
            tramos.shift();
            continue;
          }
          if (leido >= total) {
            dejarDeMirar();
            fin ??= {};
            return c.close();
          }
          if (fin) {
            dejarDeMirar();
            return c.error(fin.error ?? new TypeError("Se cortó la descarga"));
          }
          await proximoCambio();
        }
      },
      cancel(motivo) {
        dejarDeMirar();
        acabar(motivo ?? new DOMException("Cancelada", "AbortError"));
      },
    },
    { highWaterMark: 0 },
  );
}
