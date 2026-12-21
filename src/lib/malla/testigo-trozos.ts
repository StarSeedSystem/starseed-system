/**
 * testigo-trozos — modo testigo de una orden de prueba: fragmentación cifrada verificable (LAB1220E · 2026-12-21).
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 * Un testigo se enciende SOLO para una orden de prueba concreta (lleva su id), caduca, tiene memoria acotada y se apaga
 * solo. Mientras está encendido, cada relevo, cada carril del reparto multicarril, la puerta de internet y el destino le
 * pasan lo que ven pasar; el testigo guarda SOLO:
 *   · el tramo (quién lo vio), el id de la transferencia y el índice del trozo si se conocen;
 *   · el tamaño y la huella SHA-256 del texto SELLADO (nunca del claro: lo sellado es lo único que ve quien reenvía);
 *   · si la trama tiene la forma sellada (true), no la tiene (false = «en claro») o no se sabe (null);
 *   · si el relevo, con lo que tiene (su propia privada), consiguió abrir el sobre (debe fallar).
 * Nunca guarda contenido ni claves: ni el texto de la trama, ni la oferta, ni los bytes del túnel (lo comprueba la prueba).
 *
 * «El relevo no tuvo la clave» se comprueba DE VERDAD: el motor del relevo le pasa al testigo su propio `abrir` (la
 * privada ECDH del relevo, lo único secreto que tiene) y el testigo intenta abrir el sobre del mensaje o la oferta sellada
 * del archivo (que es lo único que lleva la clave de contenido de los trozos). Si abre, `relevoSinClave` es false. Si no
 * hubo nada que intentar abrir, «sin medir». En el túnel de la puerta lo que hay es TLS de punta a punta (quien pide ↔ el
 * sitio): el testigo comprueba que los bytes tienen forma de registros TLS; no puede probar que el relevo no tenga la
 * sesión TLS, así que ahí `relevoSinClave` queda «sin medir» (no se finge).
 *
 * Puro: sin `node:*` ni DOM (WebCrypto para la huella). Nunca lanza.
 */

import { calcularSha256 } from "@/lib/malla/huella-archivo";
import { abrirOferta, esOfertaCifrada, type AbrirSobreFn } from "@/lib/malla/cifrado-archivo";
import type { RecipientEnvelope } from "@/ai/astraura/mesh/recipient-crypto";
import type { TramaDatos } from "@/lib/malla/relevo/sobre";

/** Vida máxima de un testigo encendido (la orden universal vive 2 h, pero un testigo no necesita tanto). */
export const VIDA_MAX_TESTIGO_MS = 30 * 60_000;
/** Tras caducar, el informe se puede leer este rato; después se borra todo. */
export const GRACIA_INFORME_MS = 2 * 60_000;
/** Tope de trozos anotados por orden: lo que pase de aquí se cuenta como desbordado (el informe queda incompleto). */
export const MAX_TROZOS_TESTIGO = 4096;
/** Tope de intentos de apertura por orden (cada uno es una operación de WebCrypto). */
const MAX_APERTURAS = 64;

export type TipoTramo = "relevo" | "carril" | "puerta" | "destino";
export type ClaseTrozo = "mensaje" | "oferta" | "trozo" | "video" | "tunel";

export interface TrozoVisto {
  tramo: string;
  tipo: TipoTramo;
  clase: ClaseTrozo;
  transferencia: string | null;
  indice: number | null;
  bytes: number;
  /** SHA-256 (hex) del texto sellado tal como pasó; null si no se pudo calcular. */
  huella: string | null;
  /** true = forma sellada; false = en claro; null = no se sabe. */
  sellado: boolean | null;
  /** Solo en el destino: el destino lo reconoció como repetido y lo descartó. */
  descartado?: boolean;
  /** Túnel: sentido del flujo («ida» = de quien pide hacia el sitio). */
  sentido?: "ida" | "vuelta";
}

export interface AperturaIntentada {
  tramo: string;
  transferencia: string | null;
  abrio: boolean;
}

export interface InformeTestigo {
  orden: string;
  privada: boolean;
  /** false si se desbordó la memoria acotada (lo no anotado no se puede dar por bueno). */
  completo: boolean;
  desbordados: number;
  trozos: TrozoVisto[];
  aperturas: AperturaIntentada[];
}

export interface ArmadoTestigo {
  orden: string;
  /** Epoch ms. Se recorta a `VIDA_MAX_TESTIGO_MS` desde ahora. */
  hastaMs: number;
  /** Transferencia privada (cifrado obligatorio, SIM1217C): una trama en claro es un fallo. */
  privada: boolean;
  /** Si se da, solo se anotan las tramas del relevo de este origen hacia este destino (los acuses de vuelta no). */
  par?: { origen: string; destino: string };
}

/** Lo que el motor del relevo le pasa al testigo (gancho aditivo de `relevo/motor.ts`). */
export interface TestigoRelevo {
  /** Una trama que este relevo reenvía; `abrir` es el abridor del propio relevo (su privada). */
  relevo?(t: TramaDatos, abrir: (sobre: unknown) => Promise<unknown | null>): void;
  /** Una trama que llegó a su destino (esta neurona); `duplicado` = el motor la reconoció y la descartó. */
  destino?(t: TramaDatos, duplicado: boolean): void;
}

/** Lo que la puerta de internet le pasa al testigo (gancho aditivo de `puerta/tunel.ts`). */
export interface TestigoTunel {
  tunel(x: { sesion: string; sentido: "ida" | "vuelta"; n: number | null; bytes: Uint8Array; rol: "puerta" | "rele" }): void;
}

export interface EntradaTestigo {
  tramo: string;
  tipo: TipoTramo;
  clase: ClaseTrozo;
  transferencia?: string | null;
  indice?: number | null;
  /** El texto o los bytes SELLADOS tal como pasan (solo se usan para la huella y el tamaño; no se guardan). */
  datos: string | Uint8Array;
  sellado: boolean | null;
  descartado?: boolean;
  sentido?: "ida" | "vuelta";
}

export interface Testigo {
  /** Enciende el testigo para UNA orden (apaga lo anterior). false si la orden no es válida o ya caducó. */
  armar(a: ArmadoTestigo): boolean;
  /** Id de la orden para la que está encendido ahora, o null. */
  orden(): string | null;
  anotar(e: EntradaTestigo): void;
  /** Adaptador para el motor del relevo de esta neurona; `tramo` = el nombre de esta neurona. */
  paraRelevo(tramo: string): TestigoRelevo;
  /** Adaptador para el gestor de la puerta de esta neurona. */
  paraTunel(tramo: string): TestigoTunel;
  /** El informe de esa orden (espera a las huellas pendientes). null si no es la orden encendida o ya se borró. */
  informe(orden: string): Promise<InformeTestigo | null>;
  apagar(): void;
  /** Lo que el testigo tiene en memoria, tal cual (para comprobar que no guarda contenido). */
  volcado(): string;
}

/* ───────── forma sellada ───────── */

function parsear(texto: string): Record<string, unknown> | null {
  try {
    const x = JSON.parse(texto);
    return x && typeof x === "object" && !Array.isArray(x) ? (x as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

const RE_B64 = /^[A-Za-z0-9+/_-]+={0,2}$/;

/** ¿Es un sobre `recipient-crypto` v:3 (ECDH → AES-GCM)? */
export function esSobreSellado(x: unknown): x is RecipientEnvelope {
  const o = x as Record<string, unknown> | null;
  return !!o && typeof o === "object" && o.v === 3 && typeof o.iv === "string" && typeof o.ct === "string" && o.ct.length >= 24 && RE_B64.test(o.ct) && !!o.epk && typeof o.epk === "object";
}

/** ¿Es una trama de `sesion-cifrada` (`nl.cif`) con cifrado y etiqueta (≥ 16 bytes)? */
export function esTramaSesionCifrada(texto: string): boolean {
  const o = parsear(texto);
  return !!o && o.t === "nl.cif" && typeof o.s === "string" && typeof o.n === "number" && Number.isSafeInteger(o.n) && typeof o.c === "string" && o.c.length >= 24 && RE_B64.test(o.c);
}

/**
 * Lector incremental de registros TLS (cabecera de 5 bytes: tipo 20–24, versión 3.x, longitud ≤ 2^14 + 2048). Solo
 * guarda la cabecera a medias y cuántos bytes faltan del registro: nunca el contenido. `comer` devuelve false en cuanto
 * algo no tiene forma de TLS (y desde entonces siempre false).
 */
export function crearLectorTls(): { comer(b: Uint8Array): boolean; valido(): boolean } {
  let resto = 0;
  const cab: number[] = [];
  let ok = true;
  return {
    comer(b) {
      if (!ok) return false;
      let i = 0;
      while (i < b.length) {
        if (resto > 0) {
          const k = Math.min(resto, b.length - i);
          resto -= k;
          i += k;
          continue;
        }
        cab.push(b[i++]);
        if (cab.length < 5) continue;
        const [tipo, mayor, menor, l1, l2] = cab;
        cab.length = 0;
        const largo = (l1 << 8) | l2;
        if (tipo < 20 || tipo > 24 || mayor !== 3 || menor > 4 || largo === 0 || largo > 16384 + 2048) {
          ok = false;
          return false;
        }
        resto = largo;
      }
      return true;
    },
    valido: () => ok,
  };
}

/* ───────── el testigo ───────── */

interface Estado {
  armado: Required<Pick<ArmadoTestigo, "orden" | "privada">> & { hasta: number; par?: ArmadoTestigo["par"] };
  trozos: TrozoVisto[];
  aperturas: AperturaIntentada[];
  desbordados: number;
  /** Transferencias de archivo vistas: «sellada» (oferta cifrada) o «claro» (oferta en claro). Solo el id. */
  modos: Map<string, "sellada" | "claro">;
  /** Ofertas cuyo intento de apertura ya se hizo (por tramo). */
  intentadas: Set<string>;
  /** Túnel: lector TLS por tramo|sesión|sentido (solo cabeceras). */
  tls: Map<string, ReturnType<typeof crearLectorTls>>;
}

const RE_ORDEN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,95}$/;

export function crearTestigo(opc: { ahora?: () => number; maxTrozos?: number } = {}): Testigo {
  const ahora = opc.ahora ?? (() => Date.now());
  const maxTrozos = opc.maxTrozos ?? MAX_TROZOS_TESTIGO;
  let est: Estado | null = null;
  let pendientes: Promise<unknown>[] = [];

  /** Encendido y no caducado. Pasada la gracia, se borra todo (se apaga solo). */
  function vivo(): Estado | null {
    if (!est) return null;
    const t = ahora();
    if (t > est.armado.hasta + GRACIA_INFORME_MS) {
      est = null;
      pendientes = [];
      return null;
    }
    return t <= est.armado.hasta ? est : null;
  }

  function seguir(p: Promise<unknown>): void {
    pendientes.push(p);
    if (pendientes.length > 256) pendientes = pendientes.slice(-256);
  }

  function anotar(e: EntradaTestigo): void {
    try {
      const s = vivo();
      if (!s) return;
      if (s.trozos.length >= maxTrozos) {
        s.desbordados++;
        return;
      }
      const datos = typeof e.datos === "string" ? new TextEncoder().encode(e.datos) : e.datos;
      const t: TrozoVisto = {
        tramo: String(e.tramo).slice(0, 64),
        tipo: e.tipo,
        clase: e.clase,
        transferencia: typeof e.transferencia === "string" ? e.transferencia.slice(0, 100) : null,
        indice: typeof e.indice === "number" && Number.isInteger(e.indice) && e.indice >= 0 ? e.indice : null,
        bytes: datos.byteLength,
        huella: null,
        sellado: e.sellado,
        ...(e.descartado ? { descartado: true } : {}),
        ...(e.sentido ? { sentido: e.sentido } : {}),
      };
      s.trozos.push(t);
      // La huella se calcula sobre una copia de los bytes sellados, que se suelta al acabar: no se guarda nada más.
      seguir(
        calcularSha256(datos.slice()).then((h) => {
          t.huella = h;
        }),
      );
    } catch {
      /* el testigo nunca tumba el envío */
    }
  }

  function intentarAbrir(s: Estado, tramo: string, transferencia: string | null, intento: () => Promise<boolean>): void {
    if (s.aperturas.length >= MAX_APERTURAS) return;
    const a: AperturaIntentada = { tramo, transferencia, abrio: false };
    s.aperturas.push(a);
    seguir(
      intento()
        .then((abrio) => {
          a.abrio = abrio;
        })
        .catch(() => {
          a.abrio = false;
        }),
    );
  }

  /** Clasifica una trama del relevo y la anota. `abrir` solo en el relevo (lo que tiene el relevo). */
  function tramaRelevo(tramo: string, tipo: TipoTramo, t: TramaDatos, extra: { abrir?: (sobre: unknown) => Promise<unknown | null>; descartado?: boolean }): void {
    const s = vivo();
    if (!s || !t || typeof t.p !== "string") return;
    const par = s.armado.par;
    // Solo el sentido de la transferencia (origen → destino): los acuses de vuelta no son trozos de la carga.
    if (par && !(t.o === par.origen && t.d === par.destino)) return;
    const base = { tramo, tipo, datos: t.p, ...(extra.descartado ? { descartado: true } : {}) };
    if (t.k === "fa") return; // acuse de una trama de archivo: solo un id
    if (t.k === "m" || t.k === "a") {
      const sobre = parsear(t.p);
      const sellado = esSobreSellado(sobre);
      anotar({ ...base, clase: "mensaje", transferencia: t.id, indice: 0, sellado });
      if (extra.abrir && sellado) {
        const abrir = extra.abrir;
        intentarAbrir(s, tramo, t.id, async () => (await abrir(sobre)) !== null);
      }
      return;
    }
    // k === "f": lo que sale de `canal-sellado` (oferta cifrada, trozos sellados) o, con un par antiguo, en claro.
    const m = parsear(t.p);
    if (!m || typeof m.t !== "string") return;
    const id = typeof m.id === "string" ? m.id : null;
    if (m.t === "archivo.oferta.cif") {
      if (id) s.modos.set(id, "sellada");
      anotar({ ...base, clase: "oferta", transferencia: id, indice: null, sellado: esOfertaCifrada(m) });
      const clave = `${tramo}|${id}`;
      if (extra.abrir && id && esOfertaCifrada(m) && !s.intentadas.has(clave)) {
        s.intentadas.add(clave);
        const abrir = extra.abrir;
        // La clave de contenido de los trozos solo viaja dentro de estos sobres: sin abrirlos, el relevo no la tiene.
        intentarAbrir(s, tramo, id, async () => (await abrirOferta(m, { abrir: abrir as AbrirSobreFn, verificar: null })) !== null);
      }
      return;
    }
    if (m.t === "archivo.oferta" || m.t === "archivo.anuncio") {
      if (id) s.modos.set(id, "claro");
      anotar({ ...base, clase: "oferta", transferencia: id, indice: null, sellado: false });
      return;
    }
    if (m.t === "archivo.chunk") {
      const modo = id ? s.modos.get(id) : undefined;
      anotar({ ...base, clase: "trozo", transferencia: id, indice: typeof m.index === "number" ? m.index : null, sellado: modo === "sellada" ? true : modo === "claro" ? false : null });
    }
    // Lo demás (aceptar, progreso, fin, ok…) es control del motor de archivos, no un trozo.
  }

  return {
    armar(a) {
      try {
        if (!a || typeof a.orden !== "string" || !RE_ORDEN.test(a.orden) || typeof a.hastaMs !== "number" || !Number.isFinite(a.hastaMs)) return false;
        const t = ahora();
        if (a.hastaMs <= t) return false;
        est = {
          armado: { orden: a.orden, privada: a.privada !== false, hasta: Math.min(a.hastaMs, t + VIDA_MAX_TESTIGO_MS), ...(a.par ? { par: { origen: a.par.origen, destino: a.par.destino } } : {}) },
          trozos: [],
          aperturas: [],
          desbordados: 0,
          modos: new Map(),
          intentadas: new Set(),
          tls: new Map(),
        };
        pendientes = [];
        return true;
      } catch {
        return false;
      }
    },
    orden: () => vivo()?.armado.orden ?? null,
    anotar,
    paraRelevo(tramo) {
      return {
        relevo: (t, abrir) => {
          try {
            tramaRelevo(tramo, "relevo", t, { abrir });
          } catch {
            /* solo testigo */
          }
        },
        destino: (t, duplicado) => {
          try {
            tramaRelevo(tramo, "destino", t, { descartado: duplicado });
          } catch {
            /* solo testigo */
          }
        },
      };
    },
    paraTunel(tramo) {
      return {
        tunel: (x) => {
          try {
            const s = vivo();
            if (!s || !(x.bytes instanceof Uint8Array)) return;
            const clave = `${tramo}|${x.sesion}|${x.sentido}`;
            let lector = s.tls.get(clave);
            if (!lector) {
              if (s.tls.size >= 64) return;
              lector = crearLectorTls();
              s.tls.set(clave, lector);
            }
            const tls = lector.comer(x.bytes);
            anotar({ tramo, tipo: x.rol === "puerta" ? "puerta" : "relevo", clase: "tunel", transferencia: `tunel:${x.sentido}`, indice: x.n, datos: x.bytes, sellado: tls, sentido: x.sentido });
          } catch {
            /* solo testigo */
          }
        },
      };
    },
    async informe(orden) {
      try {
        if (!est || est.armado.orden !== orden) return null;
        await Promise.all(pendientes.splice(0));
        const s = est;
        if (!s || ahora() > s.armado.hasta + GRACIA_INFORME_MS) {
          vivo();
          return null;
        }
        return {
          orden: s.armado.orden,
          privada: s.armado.privada,
          completo: s.desbordados === 0,
          desbordados: s.desbordados,
          trozos: s.trozos.map((t) => ({ ...t })),
          aperturas: s.aperturas.map((a) => ({ ...a })),
        };
      } catch {
        return null;
      }
    },
    apagar() {
      est = null;
      pendientes = [];
    },
    volcado() {
      if (!est) return "null";
      return JSON.stringify({ armado: est.armado, trozos: est.trozos, aperturas: est.aperturas, desbordados: est.desbordados, modos: [...est.modos.entries()], tls: [...est.tls.keys()] });
    },
  };
}

/* ───────── la comprobación de la orden ───────── */

export type RelevoSinClave = true | false | "sin medir";

export interface BloqueTestigo {
  estado: "ok" | "fallo" | "sin-medir";
  motivo: string;
  /** Trozos vistos por cada tramo (relevos, carriles, puerta, destino). */
  porTramo: Array<{ tramo: string; tipo: TipoTramo; trozos: number; bytes: number }>;
  /** Trozos distintos (transferencia + índice) vistos por los testigos de en medio. */
  trozos: number;
  /** Repetidos que vio el destino (descartados bien o no). */
  duplicados: number;
  perdidos: number;
  /** Trozos que viajaron sin la forma sellada. */
  claro: number;
  relevoSinClave: RelevoSinClave;
}

function claveDe(t: TrozoVisto): string | null {
  if (!t.transferencia) return null;
  return `${t.transferencia}#${t.indice ?? "o"}`;
}

/**
 * Comprueba lo que devuelven los testigos de en medio y el del destino:
 *   1 · el relevo no tuvo la clave (intentó abrir con su privada y no pudo);
 *   2 · cada trozo llegó al destino con la MISMA huella con la que pasó por en medio (y, con `huellaArchivoIgual`, el
 *       archivo recompuesto es el de origen: LAB1220B);
 *   3 · sin perdidos (lo visto en medio llega; sin huecos de índice) y los duplicados se cuentan; un repetido que el
 *       destino no descartó solo es bueno si el archivo recompuesto salió igual;
 *   4 · en una transferencia privada ningún trozo viaja en claro.
 * Sin datos de los testigos o del destino → «sin-medir» (nunca verde). Puro.
 */
export function comprobarTestigos(e: { privada: boolean; testigos: Array<InformeTestigo | null>; destino: InformeTestigo | null; huellaArchivoIgual?: boolean | null }): BloqueTestigo {
  const medios = e.testigos.filter((x): x is InformeTestigo => !!x);
  const todos = [...medios, ...(e.destino ? [e.destino] : [])];
  const porTramoMapa = new Map<string, { tramo: string; tipo: TipoTramo; trozos: number; bytes: number }>();
  for (const inf of todos)
    for (const t of inf.trozos) {
      const k = `${t.tipo}|${t.tramo}`;
      const p = porTramoMapa.get(k) ?? { tramo: t.tramo, tipo: t.tipo, trozos: 0, bytes: 0 };
      p.trozos++;
      p.bytes += t.bytes;
      porTramoMapa.set(k, p);
    }
  const porTramo = [...porTramoMapa.values()];
  const enMedio = medios.flatMap((x) => x.trozos.filter((t) => t.tipo !== "destino"));
  const enDestino = e.destino?.trozos ?? [];
  const aperturas = medios.flatMap((x) => x.aperturas.filter((a) => enMedio.some((t) => t.tramo === a.tramo && t.tipo === "relevo")));
  const relevoSinClave: RelevoSinClave = aperturas.some((a) => a.abrio) ? false : aperturas.length > 0 ? true : "sin medir";

  // Túnel: los índices son de cada salto (cada uno trocea a su manera); se comprueba la forma TLS y que cada sentido
  // suma los mismos bytes en todos los tramos que lo vieron.
  const tunel = [...enMedio, ...enDestino].filter((t) => t.clase === "tunel");
  const resto = enMedio.filter((t) => t.clase !== "tunel");
  const restoDestino = enDestino.filter((t) => t.clase !== "tunel");

  const unicosMedio = new Map<string, TrozoVisto>();
  for (const t of resto) {
    const k = claveDe(t);
    if (k && !unicosMedio.has(k)) unicosMedio.set(k, t);
  }
  const vistosDestino = new Map<string, TrozoVisto[]>();
  for (const t of restoDestino) {
    const k = claveDe(t);
    if (!k) continue;
    vistosDestino.set(k, [...(vistosDestino.get(k) ?? []), t]);
  }
  let duplicados = 0;
  let duplicadosSinDescartar = 0;
  for (const lista of vistosDestino.values()) {
    duplicados += lista.length - 1;
    duplicadosSinDescartar += Math.max(0, lista.filter((t) => !t.descartado).length - 1);
  }
  let perdidos = 0;
  let alterados = 0;
  if (e.destino) {
    for (const [k, t] of unicosMedio) {
      const d = vistosDestino.get(k);
      if (!d) perdidos++;
      else if (t.huella && d.every((x) => x.huella && x.huella !== t.huella)) alterados++;
    }
    // Huecos de índice por transferencia (0..máximo visto en cualquier tramo) que no llegaron al destino ni se vieron en medio.
    const maximos = new Map<string, number>();
    for (const t of [...resto, ...restoDestino]) if (t.clase === "trozo" && t.transferencia && t.indice !== null) maximos.set(t.transferencia, Math.max(maximos.get(t.transferencia) ?? -1, t.indice));
    for (const [tr, max] of maximos)
      for (let i = 0; i <= max; i++) {
        const k = `${tr}#${i}`;
        if (!vistosDestino.has(k) && !unicosMedio.has(k)) perdidos++;
      }
  }
  const unicosTodos = new Map<string, TrozoVisto>();
  for (const t of [...resto, ...restoDestino]) {
    const k = claveDe(t) ?? `sin-id#${unicosTodos.size}`;
    if (!unicosTodos.has(k) || t.sellado === false) unicosTodos.set(k, t);
  }
  const claro = [...unicosTodos.values()].filter((t) => t.sellado === false).length + tunel.filter((t) => t.sellado === false).length;
  const sinForma = [...unicosTodos.values()].filter((t) => t.sellado === null).length;
  let tunelDescuadrado = 0;
  for (const sentido of ["ida", "vuelta"] as const) {
    const sumas = new Map<string, number>();
    for (const t of tunel) if (t.sentido === sentido) sumas.set(t.tramo, (sumas.get(t.tramo) ?? 0) + t.bytes);
    if (new Set(sumas.values()).size > 1) tunelDescuadrado++;
  }
  perdidos += tunelDescuadrado;

  const trozos = unicosMedio.size + tunel.filter((t) => t.tipo !== "destino").length;
  const incompleto = todos.some((x) => !x.completo);
  const base = { porTramo, trozos, duplicados, perdidos, claro, relevoSinClave };
  const fallo = (motivo: string): BloqueTestigo => ({ ...base, estado: "fallo", motivo });
  const sinMedir = (motivo: string): BloqueTestigo => ({ ...base, estado: "sin-medir", motivo });

  if (!medios.length || (!enMedio.length && !tunel.length)) return sinMedir("sin-testigo");
  if (e.privada && claro > 0) return fallo("en-claro");
  if (relevoSinClave === false) return fallo("relevo-con-clave");
  if (alterados > 0) return fallo("trozo-alterado");
  if (perdidos > 0) return fallo(tunelDescuadrado ? "bytes-descuadrados" : "trozos-perdidos");
  if (duplicadosSinDescartar > 0 && e.huellaArchivoIgual !== true) return fallo("duplicado-sin-descartar");
  if (incompleto) return sinMedir("testigo-desbordado");
  if (resto.length && !e.destino) return sinMedir("sin-destino");
  if (e.privada && sinForma > 0) return sinMedir("forma-desconocida");
  if (enMedio.some((t) => t.tipo === "relevo" && t.clase !== "tunel") && relevoSinClave === "sin medir") return sinMedir("relevo-sin-medir");
  return { ...base, estado: "ok", motivo: "ok" };
}

/** Resumen de una línea para `enlaces.log` (ver `lineaFinMalla`). */
export function lineaTestigo(b: BloqueTestigo): string {
  const r = b.relevoSinClave === true ? "si" : b.relevoSinClave === false ? "no" : "sin-medir";
  return `testigo=${b.estado} trozos=${b.trozos} dup=${b.duplicados} perdidos=${b.perdidos} claro=${b.claro} relevo-sin-clave=${r}${b.estado === "ok" ? "" : ` testigo-motivo=${b.motivo}`}`;
}

/** El bloque cuando no hubo testigo que preguntar (nunca verde). */
export const BLOQUE_TESTIGO_SIN_MEDIR: Readonly<BloqueTestigo> = Object.freeze<BloqueTestigo>({
  estado: "sin-medir",
  motivo: "sin-testigo",
  porTramo: [],
  trozos: 0,
  duplicados: 0,
  perdidos: 0,
  claro: 0,
  relevoSinClave: "sin medir",
});
