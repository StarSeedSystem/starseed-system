/**
 * cascada — datos del espectrograma (cascada de potencia por frecuencia en el tiempo) (RAD1216).
 * ═══════════════════════════════════════════════════════════════════════════════
 * Dos modos que NUNCA se mezclan:
 *   · «real»: solo entran lecturas medidas con fuente y hora; los huecos quedan `null` (no se interpola).
 *   · «simulacion»: datos generados con semilla, etiquetados «SIMULACIÓN» en cada celda; sirven para probar y
 *     demostrar la interfaz y no se presentan jamás como medidos.
 * Módulo PURO: el tiempo y el azar entran por parámetro.
 */

import type { SenalEspectro } from "@/lib/senales/espectro/tipos";
import type { LecturaEspectro } from "./tipos";

export type ModoCascada = "real" | "simulacion";

export interface ConfigCascada {
  modo: ModoCascada;
  desdeKhz: number;
  hastaKhz: number;
  /** Ancho de cada casilla en kHz. */
  resolucionKhz: number;
  /** Filas máximas que se conservan (las más viejas se tiran). */
  filasMax?: number;
}

export interface FilaCascada {
  /** Hora de la fila (epoch ms). */
  t: number;
  /** Potencia máxima vista en cada casilla (dBm); null = nadie midió ahí. */
  potenciaDbm: (number | null)[];
  /** Fuente de la lectura más fuerte de cada casilla; null si no hay. */
  fuente: (string | null)[];
}

export interface Cascada {
  config: Required<ConfigCascada>;
  /** Frecuencia central de cada casilla (kHz). */
  frecuenciasKhz: number[];
  filas: FilaCascada[];
  /** Etiqueta que la interfaz debe mostrar siempre en modo simulación. */
  etiqueta: string | null;
  descartadas: { motivo: string; cantidad: number }[];
}

export const ETIQUETA_SIMULACION = "SIMULACIÓN: datos de ejemplo, no son mediciones";
export const FUENTE_SIMULACION = "SIMULACIÓN";
const MAX_CASILLAS = 4096;

/** Crea una cascada vacía. Devuelve null si el rango o la resolución no son válidos o dan demasiadas casillas. */
export function crearCascada(c: ConfigCascada): Cascada | null {
  const { desdeKhz, hastaKhz, resolucionKhz } = c;
  if (![desdeKhz, hastaKhz, resolucionKhz].every(Number.isFinite) || desdeKhz < 0 || hastaKhz <= desdeKhz || resolucionKhz <= 0) return null;
  const n = Math.ceil((hastaKhz - desdeKhz) / resolucionKhz);
  if (n < 1 || n > MAX_CASILLAS) return null;
  return {
    config: { ...c, filasMax: c.filasMax ?? 200 },
    frecuenciasKhz: Array.from({ length: n }, (_, i) => desdeKhz + resolucionKhz * (i + 0.5)),
    filas: [],
    etiqueta: c.modo === "simulacion" ? ETIQUETA_SIMULACION : null,
    descartadas: [],
  };
}

/** Adaptador desde el espectrómetro: las señales sin frecuencia o sin fuerza no sirven para pintar. */
export function lecturasDeSenales(senales: readonly SenalEspectro[]): LecturaEspectro[] {
  const out: LecturaEspectro[] = [];
  for (const s of senales) {
    if (s.frecuenciaKhz === null || s.fuerzaDbm === null) continue;
    out.push({
      frecuenciaKhz: s.frecuenciaKhz, anchoKhz: s.anchoKhz, potenciaDbm: s.fuerzaDbm, fuente: s.fuente, medidoEn: s.medidoEn,
      origen: s.origen,
    });
  }
  return out;
}

function nota(c: Cascada, motivo: string): void {
  const f = c.descartadas.find((d) => d.motivo === motivo);
  if (f) f.cantidad++;
  else c.descartadas.push({ motivo, cantidad: 1 });
}

/**
 * Añade una fila con lo medido en `t`. En modo real solo entran lecturas `origen: "medida"` con fuente y hora; en
 * modo simulación solo `simulada`. Lo demás se descarta y se cuenta con su motivo. Inmutable: devuelve otra cascada.
 */
export function añadirFila(cascada: Cascada, lecturas: readonly LecturaEspectro[], t: number): Cascada {
  const c: Cascada = { ...cascada, filas: [...cascada.filas], descartadas: cascada.descartadas.map((d) => ({ ...d })) };
  const { desdeKhz, resolucionKhz } = c.config;
  const n = c.frecuenciasKhz.length;
  const pot: (number | null)[] = Array(n).fill(null);
  const fue: (string | null)[] = Array(n).fill(null);
  for (const l of lecturas) {
    if (c.config.modo === "real") {
      if (l.origen === "simulada") { nota(c, "simulada: no entra en la cascada real"); continue; }
      if (l.origen !== "medida") { nota(c, `origen «${l.origen}»: solo se pintan lecturas medidas`); continue; }
      if (!l.fuente?.trim()) { nota(c, "sin fuente"); continue; }
      if (l.medidoEn === null || !Number.isFinite(l.medidoEn)) { nota(c, "sin hora"); continue; }
    } else if (l.origen !== "simulada") {
      nota(c, "lectura real: no se mezcla con una simulación");
      continue;
    }
    if (l.potenciaDbm === null || !Number.isFinite(l.potenciaDbm) || !Number.isFinite(l.frecuenciaKhz)) { nota(c, "sin potencia o frecuencia"); continue; }
    const mitad = (l.anchoKhz ?? 0) / 2;
    const i0 = Math.max(0, Math.floor((l.frecuenciaKhz - mitad - desdeKhz) / resolucionKhz));
    const i1 = Math.min(n - 1, Math.floor((l.frecuenciaKhz + mitad - desdeKhz) / resolucionKhz));
    if (l.frecuenciaKhz + mitad < desdeKhz || i0 > n - 1 || i1 < 0) { nota(c, "fuera del rango de la cascada"); continue; }
    for (let i = i0; i <= i1; i++) {
      const p = pot[i];
      if (p === null || l.potenciaDbm > p) { pot[i] = l.potenciaDbm; fue[i] = l.fuente; }
    }
  }
  c.filas.push({ t, potenciaDbm: pot, fuente: fue });
  const tope = c.config.filasMax;
  if (c.filas.length > tope) c.filas = c.filas.slice(c.filas.length - tope);
  return c;
}

/** Generador pseudoaleatorio mulberry32: mismo resultado con la misma semilla. */
export function azarSemilla(semilla: number): () => number {
  let a = semilla >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Lecturas SIMULADAS para una cascada en modo simulación: unas portadoras fijas con altibajos y ruido. Todas llevan
 * `origen: "simulada"` y la fuente «SIMULACIÓN». No sirve para decidir nada (el detector las descarta).
 */
export function lecturasSimuladas(c: Cascada, t: number, semilla: number, portadoras = 3): LecturaEspectro[] {
  const azar = azarSemilla(semilla ^ Math.floor(t / 1000));
  const { desdeKhz, hastaKhz, resolucionKhz } = c.config;
  const fijas = azarSemilla(semilla);
  const out: LecturaEspectro[] = [];
  for (let k = 0; k < portadoras; k++) {
    const f = desdeKhz + fijas() * (hastaKhz - desdeKhz);
    const base = -95 + fijas() * 40;
    out.push({
      frecuenciaKhz: f, anchoKhz: resolucionKhz * (1 + Math.floor(fijas() * 3)), potenciaDbm: Math.round((base + (azar() - 0.5) * 10) * 10) / 10,
      fuente: FUENTE_SIMULACION, medidoEn: t, origen: "simulada",
    });
  }
  return out;
}

/** Matriz lista para pintar: columnas = casillas, filas = tiempo; incluye la etiqueta de simulación si la hay. */
export function aMatriz(c: Cascada): { frecuenciasKhz: number[]; tiempos: number[]; valores: (number | null)[][]; simulada: boolean; etiqueta: string | null } {
  return {
    frecuenciasKhz: c.frecuenciasKhz, tiempos: c.filas.map((f) => f.t), valores: c.filas.map((f) => f.potenciaDbm),
    simulada: c.config.modo === "simulacion", etiqueta: c.etiqueta,
  };
}

/** Qué hay en una casilla: potencia, fuente y hora de la última fila que midió algo ahí (para el texto al pasar el ratón). */
export function detalleCasilla(c: Cascada, fila: number, columna: number): { potenciaDbm: number | null; fuente: string | null; t: number | null; simulada: boolean } | null {
  const f = c.filas[fila];
  if (!f || columna < 0 || columna >= c.frecuenciasKhz.length) return null;
  const p = f.potenciaDbm[columna];
  return { potenciaDbm: p, fuente: p === null ? null : f.fuente[columna], t: p === null ? null : f.t, simulada: c.config.modo === "simulacion" };
}
