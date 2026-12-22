/**
 * internet-gratuito/vinculo-publico — el enlace automático con neuronas de OTRAS cuentas, solo para internet público
 * (INT1222-B · 2026-12-22).
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 * Contrato: `architecture/internet-gratuito-malla-1222.md` §2.5.
 *
 * Los enlaces de siempre (`red-local-nativa`, `bluetooth-directo`) exigen un vínculo recordado o la prueba de ser de la
 * misma cuenta, y por ellos pasan mensajes, archivos y llamadas. Este es OTRO tipo de enlace: se abre solo entre dos
 * aparatos que aceptaron los términos del internet gratuito y por él no pasa nada más que las tramas de la puerta.
 *
 *   · Saludo `ig.hola` firmado con una identidad efímera (`identidad-efimera`): sin cuenta, sin nombre, sin id del aparato.
 *   · Acuerdo `ig.cs` (el mismo ECDH efímero de `sesion-cifrada`, en sesiones aparte). El cifrado es obligatorio: un
 *     vecino solo cuenta cuando ha demostrado que tiene la clave, así que repetir un saludo ajeno no sirve de nada.
 *   · Tramas `ig.cif`; dentro, lotes `ig.l` de tramas de la puerta. Lo que no sea eso se tira.
 *   · Un aparato es privado O público, nunca las dos cosas: si ya está ligado como mío o vinculado, aquí se ignora.
 *
 * El medio se inyecta (`CarrilPublico`): red local, Bluetooth… El mismo vecino puede llegar por varios; se usa el mejor
 * y, si uno cae, se sigue por el otro. Sin DOM ni red propios. Nunca lanza.
 */

import {
  CADA_HOLA_MS,
  ENTRE_HOLAS_MS,
  VIDA_LIGADURA_MS,
  anuncioLimites,
  bytesUtf8,
  esperaTrasFallo,
  leerLimites,
  maxTextoPorTrama,
  nuevaCubeta,
  tomarFicha,
  type Cubeta,
  type LimitesCanal,
} from "@/lib/malla/red-local-nativa";
import { PREFIJO_TRAMA_CIFRADA, VERSION_CIFRADO, crearSesionesCifradas, limitesParaCifrado, type SesionesCifradas } from "@/lib/malla/sesion-cifrada";
import { idPublicoDeHuella, type IdentidadEfimera } from "./identidad-efimera";

export const PREFIJO_PUBLICO = '{"t":"ig.';
const PREFIJO_CIF = '{"t":"ig.cif"';

/** Vecinos de otras cuentas a la vez: más enlaces no son más internet, son más batería. */
export const MAX_VECINOS_PUBLICOS = 8;
/** Con fallos seguidos por un medio, esa ruta se suelta. */
const FALLOS_RUTA = 3;
/** Un acuerdo que no se cierra se vuelve a abrir. */
const REABRIR_ACUERDO_MS = 10_000;
/** …y antes si llega algo cifrado con una clave que ya no está: mientras tanto no nos entendemos. */
const REABRIR_PERDIDO_MS = 2_000;
const ESPERA_SESION_MS = 2_500;
/** Sin nadie al otro lado, el nombre público se renueva pasada esta edad. */
const EDAD_IDENTIDAD_MS = 60 * 60_000;
const MAX_LOTE = 32;
/** INT1222-L · Lotes de camino a la vez por medio: esperar cada acuse dejaba la red local parada una ida y vuelta por lote. */
const A_LA_VEZ: Record<TipoCarril, number> = { nativo: 3, ble: 1 };
const MAX_COLA = 512;
/** Sin contestar tantas veces, a esa dirección se la saluda solo de vez en cuando (una app anterior no contesta nunca). */
const SALUDOS_SEGUIDOS = 4;
const DESCANSO_SALUDO_MS = 5 * 60_000;
const VIDA_RETO_MS = 60_000;
/** Quien saludó pero aún no demostró que es quien dice: poco tiempo y pocos a la vez. */
const VIDA_SIN_CONFIRMAR_MS = 30_000;
const MAX_SIN_CONFIRMAR = 16;
const MAX_ACUERDOS_VISTOS = 512;
/** Mensajes en claro (con firma que comprobar) que se atienden por dirección: ráfaga y uno cada tanto. */
const LIMITE_CLARO: LimitesCanal = { maxCuerpo: 8 * 1024, porVentana: 20, ventanaMs: 10_000 };
const MAX_DIRECCIONES = 256;

export type TipoCarril = "nativo" | "ble";

export interface CarrilPublico {
  tipo: TipoCarril;
  /** Direcciones con una app StarSeed delante que no son de los míos. */
  candidatos(): Promise<string[]>;
  /** Esa dirección ya es un enlace privado (mío o vinculado): aquí no se toca. */
  esPrivada(direccion: string): boolean;
  enviar(direccion: string, json: string): Promise<{ ok: true; ms: number } | { ok: false; motivo: string }>;
  /** Lo que admite ESTA app por trama y por ventana en este medio. */
  limites(): LimitesCanal;
}

export interface DepsVinculoPublico {
  ahora(): number;
  dormir(ms: number): Promise<void>;
  /** Términos del internet gratuito aceptados y vigentes. En falso no se saluda ni se contesta. */
  activo(): boolean;
  /** Versión de los términos aceptados (viaja en el saludo). */
  terminos(): number;
  crearIdentidad(): Promise<IdentidadEfimera | null>;
  /** Verifica un sobre v2: cuerpo y huella de quien firma, o null. */
  verificar(sobre: unknown): Promise<{ cuerpo: unknown; huella: string } | null>;
  carriles: CarrilPublico[];
  nonce?(): string;
}

export interface VecinoPublico {
  id: string;
  tipo: TipoCarril;
  /** Ida y vuelta del último envío confirmado. */
  ms: number | null;
}

export interface VinculoPublico {
  miId(): string | null;
  vecinos(): VecinoPublico[];
  /** true = la otra app lo confirmó. */
  enviar(id: string, trama: unknown): Promise<boolean>;
  recibir(tipo: TipoCarril, direccion: string, cuerpo: string): Promise<void>;
  /** Saluda a quien falte, reabre acuerdos y suelta lo caducado. */
  refrescar(): Promise<void>;
  alTrama(cb: (id: string, trama: unknown) => void): () => void;
  /** `llega`: ya se puede hablar con él; `va`: se perdió; `nombre`: cambió mi nombre público. */
  alCambio(cb: (que: "llega" | "va" | "nombre", id: string) => void): () => void;
  /** Se despide y lo suelta todo. */
  cerrar(): Promise<void>;
}

interface Ruta {
  clave: string;
  carril: CarrilPublico;
  direccion: string;
  id: string;
  limites: LimitesCanal;
  /** Por aquí contestó a MI reto o llegó algo cifrado con nuestra clave: repetir un saludo suyo desde otro sitio no basta. */
  confirmada: boolean;
  /** Lo último SUYO que llegó. El acuse de un envío no cuenta: lo da la app, aunque ya no quiera saber nada de esto. */
  visto: number;
  saludada: number;
  ms: number | null;
  fallos: number;
}

interface Item {
  texto: string;
  /** Datos y acuses de túnel van numerados y pueden adelantarse; lo demás llega en el orden en que se mandó. */
  suelta: boolean;
  fin(ok: boolean): void;
}

interface Cola {
  items: Item[];
  bombeando: boolean;
  /** Lotes de camino, si alguno lleva tramas con orden, y cuántos se permiten (baja al fallar y se recupera con cada acierto). */
  deCamino: number;
  conOrden: boolean;
  tope: number;
  cubeta: Cubeta | null;
  ritmo: string;
}

interface HolaPublica {
  n: string;
  r?: string;
  limites: LimitesCanal;
}

const esNonce = (x: unknown): x is string => typeof x === "string" && /^[A-Za-z0-9_-]{16,32}$/.test(x);

function leerHolaPublica(x: unknown): HolaPublica | null {
  if (!x || typeof x !== "object") return null;
  const o = x as Record<string, unknown>;
  if (o.t !== "ig.hola" || o.v !== 1 || !esNonce(o.n)) return null;
  if (o.r !== undefined && !esNonce(o.r)) return null;
  if (typeof o.cif !== "number" || o.cif < VERSION_CIFRADO || typeof o.ter !== "number" || o.ter < 1) return null;
  return { n: o.n, ...(o.r ? { r: o.r as string } : {}), limites: leerLimites(o.lim) };
}

function nonceAlAzar(): string {
  const b = globalThis.crypto.getRandomValues(new Uint8Array(12));
  return Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
}

export function crearVinculoPublico(deps: DepsVinculoPublico): VinculoPublico {
  let identidad: IdentidadEfimera | null = null;
  let creando: Promise<IdentidadEfimera | null> | null = null;
  let sesiones: SesionesCifradas | null = null;
  /** clave|id → ruta. */
  const rutas = new Map<string, Ruta>();
  const confirmados = new Set<string>();
  const colas = new Map<string, Cola>();
  /** El reto que mandé a cada dirección: una contestación que no lo trae es de otro momento. */
  const retos = new Map<string, { n: string; at: number; veces: number }>();
  /** Acuerdos ya atendidos: uno repetido por un tercero cambiaría la clave por otra que nadie tiene. */
  const acuerdosVistos = new Set<string>();
  const claros = new Map<string, Cubeta>();
  const abiertos = new Map<string, number>();
  const esperasSesion = new Map<string, Array<() => void>>();
  const oyentesTrama = new Set<(id: string, t: unknown) => void>();
  const oyentesCambio = new Set<(que: "llega" | "va" | "nombre", id: string) => void>();
  const nonce = deps.nonce ?? nonceAlAzar;

  const claveDe = (tipo: TipoCarril, direccion: string): string => `${tipo}|${direccion}`;
  const avisar = (que: "llega" | "va" | "nombre", id: string): void => {
    for (const f of [...oyentesCambio]) {
      try {
        f(que, id);
      } catch {
        /* un oyente roto no tumba el enlace */
      }
    }
  };
  const rutasDe = (id: string): Ruta[] => [...rutas.values()].filter((r) => r.id === id);
  /** La mejor ruta confirmada: la red local antes que el Bluetooth y, a igualdad, la más rápida. */
  const mejorRuta = (id: string): Ruta | null =>
    rutasDe(id).filter((r) => r.confirmada).sort((a, b) => (a.carril.tipo === "ble" ? 1 : 0) - (b.carril.tipo === "ble" ? 1 : 0) || (a.ms ?? 1e9) - (b.ms ?? 1e9))[0] ?? null;
  const idsConocidos = (): Set<string> => new Set([...rutas.values()].map((r) => r.id));

  async function miIdentidad(): Promise<IdentidadEfimera | null> {
    if (identidad) return identidad;
    creando ??= deps.crearIdentidad().finally(() => (creando = null));
    const nueva = await creando;
    if (nueva && !identidad) {
      identidad = nueva;
      sesiones = crearSesionesCifradas({ ahora: deps.ahora, firmar: (c) => nueva.firmar(c), esperarPrueba: true });
      avisar("nombre", nueva.id);
    }
    return identidad;
  }

  function soltarRuta(r: Ruta): void {
    rutas.delete(`${r.clave}|${r.id}`);
    if (confirmados.has(r.id) ? !mejorRuta(r.id) : !rutasDe(r.id).length) perder(r.id);
  }

  function perder(id: string): void {
    for (const r of rutasDe(id)) rutas.delete(`${r.clave}|${r.id}`);
    sesiones?.olvidar(id);
    abiertos.delete(id);
    const c = colas.get(id);
    colas.delete(id);
    for (const i of c?.items.splice(0) ?? []) i.fin(false);
    despertar(id);
    if (confirmados.delete(id)) avisar("va", id);
  }

  function despertar(id: string): void {
    const l = esperasSesion.get(id);
    esperasSesion.delete(id);
    for (const f of l ?? []) f();
  }

  const mandarClaro = async (carril: CarrilPublico, direccion: string, t: "ig.hola" | "ig.cs", cuerpo: unknown): Promise<boolean> => {
    try {
      return (await carril.enviar(direccion, JSON.stringify({ t, s: cuerpo }))).ok;
    } catch {
      return false;
    }
  };

  async function saludar(carril: CarrilPublico, direccion: string, r?: string): Promise<void> {
    const yo = await miIdentidad();
    if (!yo) return;
    const clave = claveDe(carril.tipo, direccion);
    const n = nonce();
    // La contestación no abre un reto nuevo: quien saludó primero es quien sigue con el acuerdo.
    if (!r) retos.set(clave, { n, at: deps.ahora(), veces: (retos.get(clave)?.veces ?? 0) + 1 });
    const sobre = await yo.firmar({ t: "ig.hola", v: 1, n, ...(r ? { r } : {}), cif: VERSION_CIFRADO, lim: anuncioLimites(carril.limites()), ter: deps.terminos() });
    if (sobre) await mandarClaro(carril, direccion, "ig.hola", sobre);
  }

  async function abrirAcuerdo(id: string, cada = REABRIR_ACUERDO_MS, por?: Ruta): Promise<void> {
    const r = por ?? mejorRuta(id);
    if (!r || !identidad || !sesiones) return;
    if (deps.ahora() - (abiertos.get(id) ?? -Infinity) < cada) return;
    const sobre = await sesiones.iniciar(identidad.id, id);
    if (!sobre) return;
    abiertos.set(id, deps.ahora());
    await mandarClaro(r.carril, r.direccion, "ig.cs", sobre);
  }

  function esperarSesion(id: string): Promise<boolean> {
    if (sesiones?.estado(id) === "activa") return Promise.resolve(true);
    return new Promise((fin) => {
      let hecho = false;
      const acabar = (): void => {
        if (hecho) return;
        hecho = true;
        fin(sesiones?.estado(id) === "activa");
      };
      esperasSesion.set(id, [...(esperasSesion.get(id) ?? []), acabar]);
      void deps.dormir(ESPERA_SESION_MS).then(acabar);
    });
  }

  /** El otro demostró que tiene la clave de sesión. */
  function confirmar(r: Ruta): void {
    const id = r.id;
    r.confirmada = true;
    // En esa dirección ya no hay quien hubiera antes (se reinició la app o el router repartió otra vez).
    for (const x of [...rutas.values()]) if (x.clave === r.clave && x.id !== id) soltarRuta(x);
    if (confirmados.has(id)) return;
    if (confirmados.size >= MAX_VECINOS_PUBLICOS) return perder(id);
    confirmados.add(id);
    avisar("llega", id);
  }

  async function cifrar(id: string, texto: string): Promise<string | null> {
    for (let intento = 0; intento < 2; intento++) {
      const r = await sesiones?.cifrar(id, texto);
      if (!r) return null;
      if (r.ok) {
        if (r.renovar) void abrirAcuerdo(id);
        return PREFIJO_CIF + r.texto.slice(PREFIJO_TRAMA_CIFRADA.length);
      }
      if (r.motivo === "error" || intento) return null;
      await abrirAcuerdo(id, 0);
      if (!(await esperarSesion(id))) return null;
    }
    return null;
  }

  async function mandarCifrado(r: Ruta, texto: string): Promise<{ ok: boolean; ms?: number }> {
    const aire = await cifrar(r.id, texto);
    if (!aire) return { ok: false };
    try {
      return await r.carril.enviar(r.direccion, aire);
    } catch {
      return { ok: false };
    }
  }

  async function mandarLote(id: string, c: Cola, r: Ruta, lote: Item[]): Promise<void> {
    const conOrden = lote.some((i) => !i.suelta);
    c.deCamino += 1;
    c.conOrden ||= conOrden;
    const x = await mandarCifrado(r, `{"t":"ig.l","l":[${lote.map((i) => i.texto).join(",")}]}`);
    const viva = colas.get(id) === c;
    if (x.ok) {
      r.fallos = 0;
      r.ms = x.ms ?? r.ms;
      c.tope += 1;
      for (const i of lote) i.fin(true);
    } else if (!viva) {
      for (const i of lote) i.fin(false);
    } else {
      c.items.unshift(...lote);
      // Con varios de camino, fallar todos a la vez es UN fallo: se sigue de uno en uno antes de dar la ruta por perdida.
      const solo = c.deCamino === 1;
      c.tope = 1;
      if (solo) {
        r.fallos += 1;
        if (r.fallos >= FALLOS_RUTA) soltarRuta(r); // si era la última, `perder` vacía la cola
        else await deps.dormir(esperaTrasFallo(r.fallos));
      }
    }
    c.deCamino -= 1;
    if (conOrden) c.conOrden = false;
    void bombear(id);
  }

  async function bombear(id: string): Promise<void> {
    const c = colas.get(id);
    if (!c || c.bombeando) return;
    c.bombeando = true;
    try {
      while (c.items.length) {
        const r = mejorRuta(id);
        if (!r) break;
        if (c.deCamino >= Math.min(c.tope, A_LA_VEZ[r.carril.tipo])) break; // sigue al volver uno
        // Lo que admiten los dos, menos lo que añade el cifrado.
        const propio = r.carril.limites();
        const lim: LimitesCanal = { ...r.limites, maxCuerpo: Math.min(r.limites.maxCuerpo, propio.maxCuerpo) };
        const ritmo = `${r.clave}/${lim.porVentana}/${lim.ventanaMs}`;
        if (!c.cubeta || c.ritmo !== ritmo) {
          c.cubeta = nuevaCubeta(lim, deps.ahora());
          c.ritmo = ritmo;
        }
        for (;;) {
          const f = tomarFicha(c.cubeta, deps.ahora());
          c.cubeta = f.cubeta;
          if (!f.esperaMs) break;
          await deps.dormir(f.esperaMs);
        }
        const cabe = maxTextoPorTrama(limitesParaCifrado(lim)) - 32;
        const lote: Item[] = [];
        const resto: Item[] = [];
        let bytes = 0;
        let lleno = false;
        for (const i of c.items) {
          const b = bytesUtf8(i.texto) + 1;
          if (b > cabe) {
            i.fin(false); // no cabe ni sola
            continue;
          }
          lleno ||= lote.length >= MAX_LOTE || bytes + b > cabe;
          if (lleno || (c.conOrden && !i.suelta)) {
            resto.push(i);
            continue;
          }
          bytes += b;
          lote.push(i);
        }
        c.items = resto;
        if (!lote.length) break;
        void mandarLote(id, c, r, lote);
      }
    } finally {
      c.bombeando = false;
    }
  }

  /** ¿Toca atender otro mensaje en claro de esa dirección? Comprobar firmas cuesta: nadie obliga a hacerlo sin fin. */
  function hayTurno(clave: string): boolean {
    if (!claros.has(clave) && claros.size >= MAX_DIRECCIONES) claros.delete(claros.keys().next().value as string);
    const f = tomarFicha(claros.get(clave) ?? nuevaCubeta(LIMITE_CLARO, deps.ahora()), deps.ahora());
    claros.set(clave, f.cubeta);
    return f.esperaMs === 0;
  }

  const sobreDe = (cuerpo: string): unknown => {
    try {
      return (JSON.parse(cuerpo) as { s?: unknown }).s ?? null;
    } catch {
      return null;
    }
  };

  async function recibirHola(carril: CarrilPublico, direccion: string, cuerpo: string): Promise<void> {
    const clave = claveDe(carril.tipo, direccion);
    const v = await deps.verificar(sobreDe(cuerpo));
    const id = idPublicoDeHuella(v?.huella);
    const h = v ? leerHolaPublica(v.cuerpo) : null;
    const yo = await miIdentidad();
    if (!id || !h || !yo || id === yo.id) return;
    const t = deps.ahora();
    if (h.r) {
      const reto = retos.get(clave);
      if (reto?.n !== h.r || t - reto.at > VIDA_RETO_MS) return;
      retos.delete(clave);
    }
    const previa = rutas.get(`${clave}|${id}`);
    if (!previa) {
      if (!confirmados.has(id) && confirmados.size >= MAX_VECINOS_PUBLICOS) return;
      const dudosas = [...rutas.values()].filter((x) => !x.confirmada);
      if (dudosas.length >= MAX_SIN_CONFIRMAR) soltarRuta(dudosas.sort((a, b) => a.visto - b.visto)[0]);
    }
    // Un saludo suelto no alarga ni cambia una ruta que ya funciona: podría ser uno repetido.
    const r: Ruta = previa ?? { clave, carril, direccion, id, limites: h.limites, confirmada: false, visto: t, saludada: t, ms: null, fallos: 0 };
    rutas.set(`${clave}|${id}`, r);
    if (!h.r) return saludar(carril, direccion, h.n);
    Object.assign(r, { confirmada: true, limites: h.limites, visto: t, saludada: t, fallos: 0 });
    // Con sesión viva basta una trama cifrada por aquí para que el otro también dé por buena esta ruta.
    if (sesiones?.estado(id) === "activa") await mandarCifrado(r, '{"t":"ig.ok"}');
    else await abrirAcuerdo(id, REABRIR_ACUERDO_MS, r);
  }

  async function recibirAcuerdo(carril: CarrilPublico, direccion: string, cuerpo: string): Promise<void> {
    const clave = claveDe(carril.tipo, direccion);
    const v = await deps.verificar(sobreDe(cuerpo));
    const id = idPublicoDeHuella(v?.huella);
    const r = id ? rutas.get(`${clave}|${id}`) : undefined;
    if (!v || !id || !r || !identidad || !sesiones) return;
    const a = v.cuerpo as { k?: unknown; s?: unknown } | null;
    if (a?.k === "ini") {
      const visto = `${id}|${String(a.s).slice(0, 40)}`;
      if (acuerdosVistos.has(visto)) return;
      if (acuerdosVistos.size >= MAX_ACUERDOS_VISTOS) acuerdosVistos.delete(acuerdosVistos.values().next().value as string);
      acuerdosVistos.add(visto);
    }
    const antes = sesiones.info(id)?.sesion;
    const x = await sesiones.recibirAcuerdo(identidad.id, id, v.cuerpo);
    if (!x.ok) return;
    if (x.respuesta) {
      await mandarClaro(carril, direccion, "ig.cs", x.respuesta);
      despertar(id);
      return;
    }
    // Una contestación que estrena sesión solo pudo firmarla él para MI acuerdo de ahora (repetida, la sesión ya era esa).
    // Él lo sabrá con el «ok».
    if (a?.k === "res" && antes !== a.s && sesiones.info(id)?.sesion === a.s) {
      despertar(id);
      confirmar(r);
      await mandarCifrado(r, '{"t":"ig.ok"}');
    }
  }

  async function recibirCifrado(clave: string, cuerpo: string): Promise<void> {
    if (!sesiones) return;
    const texto = PREFIJO_TRAMA_CIFRADA + cuerpo.slice(PREFIJO_CIF.length);
    let abierto: { ruta: Ruta; texto: string } | null = null;
    let desconocida: Ruta | null = null;
    for (const r of [...rutas.values()].filter((x) => x.clave === clave)) {
      const d = await sesiones.descifrar(r.id, texto);
      if (d.ok) {
        r.visto = deps.ahora();
        abierto = { ruta: r, texto: d.texto };
        break;
      }
      // Una trama que no cuadra se tira sin más: en una red abierta cualquiera puede inyectar basura para cortar el enlace.
      if (d.motivo === "desconocida") desconocida = r;
    }
    if (!abierto) {
      if (desconocida && (desconocida.confirmada || !confirmados.has(desconocida.id))) await abrirAcuerdo(desconocida.id, REABRIR_PERDIDO_MS, desconocida);
      return;
    }
    let o: { t?: unknown; l?: unknown };
    try {
      o = JSON.parse(abierto.texto) as typeof o;
    } catch {
      return;
    }
    const { id } = abierto.ruta;
    if (o.t === "ig.fin") return perder(id);
    confirmar(abierto.ruta);
    if (!confirmados.has(id) || o.t !== "ig.l" || !Array.isArray(o.l)) return;
    for (const t of o.l.slice(0, MAX_LOTE)) {
      if (!t || typeof t !== "object") continue;
      for (const f of [...oyentesTrama]) {
        try {
          f(id, t);
        } catch {
          /* un oyente roto no tumba el enlace */
        }
      }
    }
  }

  async function cerrar(): Promise<void> {
    await Promise.all([...confirmados].map((id) => {
      const r = mejorRuta(id);
      return r && sesiones?.estado(id) === "activa" ? mandarCifrado(r, '{"t":"ig.fin"}') : null;
    }));
    for (const id of idsConocidos()) perder(id);
    retos.clear();
    claros.clear();
    identidad = null;
    sesiones = null;
  }

  async function refrescar(): Promise<void> {
    if (!deps.activo()) {
      if (identidad) await cerrar();
      return;
    }
    const t = deps.ahora();
    for (const r of [...rutas.values()]) {
      if (t - r.visto > (r.confirmada ? VIDA_LIGADURA_MS : VIDA_SIN_CONFIRMAR_MS) || r.carril.esPrivada(r.direccion)) soltarRuta(r);
    }
    for (const [k, r] of [...retos]) if (t - r.at > DESCANSO_SALUDO_MS * 2) retos.delete(k);
    if (identidad && !rutas.size && t - identidad.creada > EDAD_IDENTIDAD_MS) {
      identidad = null;
      sesiones = null;
    }
    for (const id of idsConocidos()) if (sesiones?.estado(id) !== "activa") await abrirAcuerdo(id);
    await Promise.all(deps.carriles.map(async (carril) => {
      let direcciones: string[] = [];
      try {
        direcciones = await carril.candidatos();
      } catch {
        /* ese medio no está */
      }
      for (const d of direcciones) {
        if (carril.esPrivada(d)) continue;
        const clave = claveDe(carril.tipo, d);
        const ruta = [...rutas.values()].find((r) => r.clave === clave && r.confirmada);
        if (ruta && t - ruta.saludada < CADA_HOLA_MS) continue;
        if (!ruta && confirmados.size >= MAX_VECINOS_PUBLICOS) break;
        const reto = retos.get(clave);
        if (reto && t - reto.at < (reto.veces < SALUDOS_SEGUIDOS ? ENTRE_HOLAS_MS : DESCANSO_SALUDO_MS)) continue;
        await saludar(carril, d);
      }
    }));
  }

  return {
    miId: () => identidad?.id ?? null,
    vecinos: () => [...confirmados].flatMap((id) => {
      const r = mejorRuta(id);
      return r ? [{ id, tipo: r.carril.tipo, ms: r.ms }] : [];
    }),
    enviar(id, trama) {
      if (!deps.activo() || !confirmados.has(id)) return Promise.resolve(false);
      let c = colas.get(id);
      if (!c) colas.set(id, (c = { items: [], bombeando: false, deCamino: 0, conOrden: false, tope: Infinity, cubeta: null, ritmo: "" }));
      if (c.items.length >= MAX_COLA) return Promise.resolve(false);
      const cola = c;
      return new Promise((fin) => {
        const k = (trama as { k?: unknown } | null)?.k;
        cola.items.push({ texto: JSON.stringify(trama), suelta: k === "dat" || k === "ack", fin });
        // En la siguiente microtarea: lo que se manda seguido sale junto.
        void Promise.resolve().then(() => bombear(id));
      });
    },
    async recibir(tipo, direccion, cuerpo) {
      if (!deps.activo() || typeof cuerpo !== "string" || !cuerpo.startsWith(PREFIJO_PUBLICO)) return;
      const carril = deps.carriles.find((c) => c.tipo === tipo);
      if (!carril || carril.esPrivada(direccion)) return;
      const clave = claveDe(tipo, direccion);
      try {
        if (cuerpo.startsWith(PREFIJO_CIF)) await recibirCifrado(clave, cuerpo);
        else if (cuerpo.length > LIMITE_CLARO.maxCuerpo || !hayTurno(clave)) return;
        else if (cuerpo.startsWith('{"t":"ig.hola"')) await recibirHola(carril, direccion, cuerpo);
        else if (cuerpo.startsWith('{"t":"ig.cs"')) await recibirAcuerdo(carril, direccion, cuerpo);
      } catch {
        /* lo de un extraño nunca tumba nada */
      }
    },
    refrescar,
    alTrama(cb) {
      oyentesTrama.add(cb);
      return () => oyentesTrama.delete(cb);
    },
    alCambio(cb) {
      oyentesCambio.add(cb);
      return () => oyentesCambio.delete(cb);
    },
    cerrar,
  };
}
