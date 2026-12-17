/**
 * banco-simulacion-arnes — el arnés común del banco de simulación de la malla (SIM1216).
 * ═══════════════════════════════════════════════════════════════════════════════════════
 * Un enlace de MENTIRA con fallos inyectados que se enchufa a las piezas REALES del sistema (motor de archivos,
 * canal multitrayecto, canal sellado, relevo, jitter de la voz, reensamblador del vídeo…): aquí NO se reimplementa
 * nada de la malla, solo se pone en medio un cable defectuoso.
 *
 * Lo que simula el cable (todo con un generador pseudoaleatorio con semilla: la prueba es repetible):
 *   · pérdida silenciosa (el trozo sale y no llega), latencia, fluctuación (jitter), reordenación, duplicados;
 *   · MTU pequeña: lo que no cabe se rechaza al enviar (`enviar` devuelve false), como el Bluetooth o la trama de 64 KiB;
 *   · corte y vuelta del medio (p. ej. «Wi‑Fi fuera 20 s», con el reloj de la prueba);
 *   · un SALTO MALICIOSO que altera los datos en tránsito (`alterar`);
 *   · nada simulado es medido: son números de prueba y así se anotan en el informe.
 *
 * Sin red, sin DOM, sin carpetas reales. Nunca toca el reloj del sistema salvo `setTimeout` (tiempos de milisegundos).
 */
import type { CanalArchivos } from "@/lib/network/archivos-malla";

/** Generador pseudoaleatorio mulberry32 (determinista con semilla). */
export function aleatorioConSemilla(semilla: number): () => number {
  let a = semilla >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Bytes de prueba reproducibles (nunca `Math.random`). */
export function bytesDePrueba(n: number, semilla = 1): Uint8Array<ArrayBuffer> {
  const r = aleatorioConSemilla(semilla);
  const d = new Uint8Array(n);
  for (let i = 0; i < n; i++) d[i] = Math.floor(r() * 256);
  return d;
}

export type Dato = string | ArrayBuffer;

export interface FallosCable {
  /** Probabilidad (0..1) de que un envío salga y no llegue nunca. */
  perdida?: number;
  /** Si es true, la pérdida solo afecta a los trozos de archivo (`archivo.chunk`, texto o binario). */
  soloTrozos?: boolean;
  /** Latencia base en ms (por defecto 1). */
  latenciaMs?: number;
  /** Fluctuación: se suma 0..jitterMs al azar a cada entrega. */
  jitterMs?: number;
  /** Probabilidad de retrasar un envío extra (`retrasoReordenMs`) para que lo adelanten los siguientes. */
  reordenar?: number;
  retrasoReordenMs?: number;
  /** Probabilidad de entregar dos veces. */
  duplicar?: number;
  /** MTU en bytes: un envío mayor se rechaza (false). */
  mtu?: number;
  /** Pérdida dirigida y determinista: si devuelve true, ese envío sale y no llega (p. ej. «pierde la 2.ª oferta»). */
  descartar?: (d: Dato) => boolean;
  /** Salto malicioso: puede cambiar lo que pasa (devuelve el dato alterado, o el mismo). Solo a quien se aplica. */
  alterar?: (d: Dato) => Dato;
  /** Capacidad en bytes/ms (para la cola simulada de `bufferedAmount`); sin esto no hay cola. */
  bytesPorMs?: number;
}

export interface EstadisticasCable {
  enviados: number;
  rechazados: number;
  perdidos: number;
  duplicados: number;
  alterados: number;
  entregados: number;
  bytesEntregados: number;
}

export interface ExtremoSim extends CanalArchivos {
  /** El motor de archivos del otro lado escucha aquí. */
  estadisticas(): EstadisticasCable;
}

export interface EnlaceSim {
  a: ExtremoSim;
  b: ExtremoSim;
  /** Corta el medio (los dos sentidos): `enviar` devuelve false y lo que iba en vuelo se pierde. */
  cortar(): void;
  /** Vuelve el medio. */
  restaurar(): void;
  arriba(): boolean;
  /** Cambia los fallos del sentido a→b o b→a en caliente. */
  fijarIda(f: FallosCable): void;
  fijarVuelta(f: FallosCable): void;
  /** Todo lo que se entregó de a→b y de b→a (texto), en orden de llegada: para auditar lo que vio el cable. */
  vistoIda(): Dato[];
  vistoVuelta(): Dato[];
}

const PREFIJO_TROZO = '{"t":"archivo.chunk"';

function esTrozoArchivo(d: Dato): boolean {
  if (typeof d === "string") return d.startsWith(PREFIJO_TROZO);
  // Trozo binario del motor: lleva la marca de su codificación; se trata como trozo todo binario.
  return true;
}

function tamano(d: Dato): number {
  return typeof d === "string" ? Buffer.byteLength(d, "utf8") : d.byteLength;
}

/**
 * Un cable entre dos extremos `CanalArchivos`. `binario` añade `enviarBinario` (enlace directo de datos);
 * `tamanoTrozo` es lo que sugiere el medio (como `CanalArchivos.tamanoTrozo`).
 */
export function crearEnlaceSim(opts: {
  semilla?: number;
  ida?: FallosCable;
  vuelta?: FallosCable;
  binario?: boolean;
  tamanoTrozo?: number;
} = {}): EnlaceSim {
  const azar = aleatorioConSemilla(opts.semilla ?? 7);
  let ida: FallosCable = opts.ida ?? {};
  let vuelta: FallosCable = opts.vuelta ?? {};
  let arriba = true;
  /** Generación del medio: al cortar, lo que iba en vuelo ya no llega. */
  let generacion = 0;
  const oyentes = { a: new Set<(d: Dato) => void>(), b: new Set<(d: Dato) => void>() };
  const visto = { ida: [] as Dato[], vuelta: [] as Dato[] };
  const estad = (): EstadisticasCable => ({ enviados: 0, rechazados: 0, perdidos: 0, duplicados: 0, alterados: 0, entregados: 0, bytesEntregados: 0 });
  const est = { a: estad(), b: estad() };

  const extremo = (yo: "a" | "b"): ExtremoSim => {
    const otro = yo === "a" ? "b" : "a";
    const fallos = () => (yo === "a" ? ida : vuelta);
    const registro = yo === "a" ? visto.ida : visto.vuelta;
    const e = est[yo];
    let enCola = 0;
    let colaHasta = 0;

    const meter = (d: Dato): boolean => {
      const f = fallos();
      e.enviados++;
      if (!arriba) {
        e.rechazados++;
        return false;
      }
      const n = tamano(d);
      if (typeof f.mtu === "number" && n > f.mtu) {
        e.rechazados++;
        return false;
      }
      const sujeto = !f.soloTrozos || esTrozoArchivo(d);
      if (sujeto && f.perdida && azar() < f.perdida) {
        e.perdidos++;
        return true; // sale pero no llega: pérdida silenciosa
      }
      if (f.descartar?.(d)) {
        e.perdidos++;
        return true;
      }
      let dato: Dato = typeof d === "string" ? d : d.slice(0);
      if (f.alterar) {
        const cambiado = f.alterar(dato);
        if (cambiado !== dato) e.alterados++;
        dato = cambiado;
      }
      const base = f.latenciaMs ?? 1;
      let espera = base + (f.jitterMs ? azar() * f.jitterMs : 0);
      if (f.reordenar && azar() < f.reordenar) espera += f.retrasoReordenMs ?? 25;
      // Cola simulada: si el medio da `bytesPorMs`, cada envío espera detrás del anterior.
      if (f.bytesPorMs) {
        const ahora = Date.now();
        colaHasta = Math.max(colaHasta, ahora) + n / f.bytesPorMs;
        espera += colaHasta - ahora;
        enCola += n;
      }
      const gen = generacion;
      const veces = f.duplicar && azar() < f.duplicar ? 2 : 1;
      if (veces === 2) e.duplicados++;
      for (let k = 0; k < veces; k++) {
        const copia: Dato = typeof dato === "string" ? dato : dato.slice(0);
        setTimeout(() => {
          if (f.bytesPorMs && k === 0) enCola = Math.max(0, enCola - n);
          if (gen !== generacion || !arriba) return; // el medio se cortó mientras iba
          registro.push(copia);
          const r = yo === "a" ? est.b : est.a;
          r.entregados++;
          r.bytesEntregados += n;
          for (const cb of Array.from(oyentes[otro])) cb(copia);
        }, Math.max(0, espera + k));
      }
      return true;
    };

    return {
      enviar: (t) => meter(t),
      ...(opts.binario ? { enviarBinario: (b: ArrayBuffer) => meter(b) } : {}),
      bufferedAmount: () => enCola,
      enlaceArriba: () => arriba,
      ...(opts.tamanoTrozo ? { tamanoTrozo: () => opts.tamanoTrozo! } : {}),
      alMensaje: (cb) => {
        oyentes[yo].add(cb);
        return () => oyentes[yo].delete(cb);
      },
      estadisticas: () => ({ ...e }),
    };
  };

  return {
    a: extremo("a"),
    b: extremo("b"),
    cortar: () => {
      arriba = false;
      generacion++;
    },
    restaurar: () => {
      arriba = true;
    },
    arriba: () => arriba,
    fijarIda: (f) => {
      ida = f;
    },
    fijarVuelta: (f) => {
      vuelta = f;
    },
    vistoIda: () => visto.ida,
    vistoVuelta: () => visto.vuelta,
  };
}

/** Espera activa con tope (el reloj es el real, de milisegundos). */
export async function esperarHasta(cond: () => boolean, plazoMs = 8000, pasoMs = 5): Promise<boolean> {
  const fin = Date.now() + plazoMs;
  while (!cond()) {
    if (Date.now() > fin) return false;
    await new Promise((r) => setTimeout(r, pasoMs));
  }
  return true;
}

export const dormir = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Flip de un byte en un texto JSON de trozo de archivo (un salto malicioso que cambia los datos sin romper el JSON). */
export function corromperTrozoBase64(d: Dato): Dato {
  if (typeof d !== "string" || !d.startsWith(PREFIJO_TROZO)) return d;
  const m = /"datosB64":"([^"]+)"/.exec(d);
  if (!m) return d;
  const b64 = m[1];
  const i = Math.floor(b64.length / 2);
  const c = b64[i] === "A" ? "B" : "A";
  return d.replace(b64, b64.slice(0, i) + c + b64.slice(i + 1));
}

/** Cambia un byte de un trozo binario (después de la cabecera). */
export function corromperTrozoBinario(d: Dato): Dato {
  if (typeof d === "string") return d;
  const x = new Uint8Array(d.slice(0));
  if (x.length > 64) x[x.length - 1] ^= 0xff;
  return x.buffer;
}

/**
 * Cable DISCRETO para flujos en tiempo real (voz, vídeo): sin temporizadores reales. Cada mensaje sale en `salidaMs`
 * y el cable decide, con la semilla, si se pierde, se duplica, cuánto tarda (latencia + jitter) y si lo adelantan.
 * Devuelve las llegadas ordenadas por hora de llegada (lo que vería el receptor). Números de prueba, no medidos.
 */
export function llegadasPorCable<T>(
  envios: Array<{ salidaMs: number; dato: T }>,
  f: Pick<FallosCable, "perdida" | "latenciaMs" | "jitterMs" | "reordenar" | "retrasoReordenMs" | "duplicar">,
  semilla = 1,
): Array<{ llegadaMs: number; dato: T }> {
  const azar = aleatorioConSemilla(semilla);
  const salida: Array<{ llegadaMs: number; dato: T; orden: number }> = [];
  let orden = 0;
  for (const e of envios) {
    if (f.perdida && azar() < f.perdida) continue;
    const veces = f.duplicar && azar() < f.duplicar ? 2 : 1;
    for (let k = 0; k < veces; k++) {
      let t = e.salidaMs + (f.latenciaMs ?? 1) + (f.jitterMs ? azar() * f.jitterMs : 0);
      if (f.reordenar && azar() < f.reordenar) t += f.retrasoReordenMs ?? 40;
      salida.push({ llegadaMs: t + k, dato: e.dato, orden: orden++ });
    }
  }
  salida.sort((a, b) => a.llegadaMs - b.llegadaMs || a.orden - b.orden);
  return salida.map(({ llegadaMs, dato }) => ({ llegadaMs, dato }));
}
