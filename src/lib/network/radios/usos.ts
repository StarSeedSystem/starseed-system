/**
 * usos — qué necesita cada tipo de dato y si una antena es apta (RAD1216).
 * ═══════════════════════════════════════════════════════════════════════════════
 * Cada requisito dice de dónde sale: «estándar» (hay una norma o un códec que fija el número) o
 * «criterio» (decisión de diseño de StarSeed: se dice así y no se presenta como norma).
 * Módulo PURO.
 */

import type { ClaseTrafico } from "@/ai/astraura/mesh/camr/tipos";
import type { UsoDato } from "./tipos";

export interface RequisitoUso {
  uso: UsoDato;
  /** Clase de tráfico del CAMR a la que corresponde. */
  claseTrafico: ClaseTrafico;
  /** 0 = más urgente. Orden de reparto cuando falta capacidad. */
  prioridad: number;
  /** Tasa útil mínima (kbps) para que el uso funcione. */
  kbpsMinimo: number;
  /** Tasa útil con la que va holgado (kbps). */
  kbpsRecomendado: number;
  /** Latencia máxima aceptable de ida (ms); null = sin tope. */
  latenciaMaxMs: number | null;
  /** true si aguanta ir lento (archivos, sincronía): entonces «limitada» en vez de «no apta». */
  tolerante: boolean;
  tipo: "estandar" | "criterio";
  fuente: string;
}

const CRITERIO = "criterio de diseño de StarSeed (no es un estándar)";

export const REQUISITOS_USO: Readonly<Record<UsoDato, RequisitoUso>> = {
  voz: {
    uso: "voz", claseTrafico: "tiempo-real", prioridad: 1, kbpsMinimo: 0.7, kbpsRecomendado: 3.2, latenciaMaxMs: 150,
    tolerante: false, tipo: "estandar",
    fuente: "Códec Codec2: modos de 0,7 a 3,2 kbps; ITU-T G.114: ida ≤ 150 ms para conversación.",
  },
  video: {
    uso: "video", claseTrafico: "tiempo-real", prioridad: 2, kbpsMinimo: 150, kbpsRecomendado: 1000, latenciaMaxMs: 300,
    tolerante: false, tipo: "criterio", fuente: CRITERIO,
  },
  archivos: {
    uso: "archivos", claseTrafico: "masivo", prioridad: 4, kbpsMinimo: 5, kbpsRecomendado: 2000, latenciaMaxMs: null,
    tolerante: true, tipo: "criterio", fuente: CRITERIO,
  },
  "control-remoto": {
    uso: "control-remoto", claseTrafico: "tiempo-real", prioridad: 1, kbpsMinimo: 10, kbpsRecomendado: 500, latenciaMaxMs: 100,
    tolerante: false, tipo: "criterio", fuente: CRITERIO,
  },
  sincronia: {
    uso: "sincronia", claseTrafico: "masivo", prioridad: 3, kbpsMinimo: 1, kbpsRecomendado: 100, latenciaMaxMs: null,
    tolerante: true, tipo: "criterio", fuente: CRITERIO,
  },
  mensajes: {
    uso: "mensajes", claseTrafico: "mensajes", prioridad: 2, kbpsMinimo: 0.1, kbpsRecomendado: 1, latenciaMaxMs: null,
    tolerante: true, tipo: "criterio", fuente: CRITERIO,
  },
  balizas: {
    uso: "balizas", claseTrafico: "control-critico", prioridad: 0, kbpsMinimo: 0.05, kbpsRecomendado: 0.3, latenciaMaxMs: null,
    tolerante: true, tipo: "criterio", fuente: CRITERIO,
  },
};

export type Aptitud = "optima" | "apta" | "limitada" | "no-apta";

export interface VeredictoUso {
  uso: UsoDato;
  aptitud: Aptitud;
  /** Tasa con la que se juzgó (kbps). */
  kbpsUsados: number | null;
  /** "medido" si salió de una medida real; "nominal" si es la tasa de capa física teórica. */
  origenKbps: "medido" | "nominal" | "sin-dato";
  motivo: string;
}

/**
 * Juzga si una antena sirve para un uso. `kbpsUtiles` ya debe llevar el descuento por ciclo de trabajo
 * (ver `kbpsUtilesLora`). Sin dato de tasa no se inventa: «no-apta» con el motivo dicho.
 */
export function aptitudParaUso(
  uso: UsoDato,
  kbpsUtiles: number | null,
  origenKbps: "medido" | "nominal",
  latenciaMs?: number | null,
): VeredictoUso {
  const r = REQUISITOS_USO[uso];
  if (kbpsUtiles === null || !Number.isFinite(kbpsUtiles)) {
    return { uso, aptitud: "no-apta", kbpsUsados: null, origenKbps: "sin-dato", motivo: "sin dato de tasa: no se asume nada" };
  }
  const base = origenKbps === "nominal" ? "tasa nominal de capa física, no rendimiento medido" : "tasa medida";
  if (r.latenciaMaxMs !== null && latenciaMs !== undefined && latenciaMs !== null && latenciaMs > r.latenciaMaxMs) {
    return { uso, aptitud: "no-apta", kbpsUsados: kbpsUtiles, origenKbps, motivo: `la latencia medida (${latenciaMs} ms) pasa del tope de ${r.latenciaMaxMs} ms` };
  }
  if (kbpsUtiles >= r.kbpsRecomendado) {
    return { uso, aptitud: "optima", kbpsUsados: kbpsUtiles, origenKbps, motivo: `${redondea(kbpsUtiles)} kbps ≥ ${r.kbpsRecomendado} recomendados (${base})` };
  }
  if (kbpsUtiles >= r.kbpsMinimo) {
    return { uso, aptitud: "apta", kbpsUsados: kbpsUtiles, origenKbps, motivo: `${redondea(kbpsUtiles)} kbps ≥ ${r.kbpsMinimo} mínimos (${base})` };
  }
  if (r.tolerante && kbpsUtiles >= r.kbpsMinimo / 4) {
    return { uso, aptitud: "limitada", kbpsUsados: kbpsUtiles, origenKbps, motivo: `va lento: ${redondea(kbpsUtiles)} kbps frente a ${r.kbpsMinimo} mínimos (${base})` };
  }
  return { uso, aptitud: "no-apta", kbpsUsados: kbpsUtiles, origenKbps, motivo: `${redondea(kbpsUtiles)} kbps no llegan a ${r.kbpsMinimo} mínimos (${base})` };
}

function redondea(v: number): number {
  return Math.round(v * 100) / 100;
}

/** Usos ordenados por prioridad (0 primero). */
export function usosPorPrioridad(usos: readonly UsoDato[]): UsoDato[] {
  return [...usos].sort((a, b) => REQUISITOS_USO[a].prioridad - REQUISITOS_USO[b].prioridad);
}
