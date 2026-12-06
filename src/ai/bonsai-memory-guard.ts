/**
 * Monitor de memoria disponible para elegir la versión de Bonsai
 * (CPD1202 · capacidad-1002).
 *
 * Elige el modelo de Bonsai (PrismML) que CABE en la RAM libre de la neurona:
 * con poca memoria el 1.7B en ONNX (WebGPU), y conforme crece el 2B, el 4B,
 * el 9B y el 27B. Los ids son los del catálogo de capas
 * (`config/capas-astraura.json`), así el instalador y el planificador hablan el
 * mismo idioma.
 *
 * Módulo PURO: sin red, sin disco, sin `node:*`. Todas las funciones son
 * TOTALES: un dato sucio se sanea, nunca lanzan.
 */

import { describirMemoria, normalizarMemoriaMB, presionMemoria } from "@/lib/memory-utils";

/** Modelos de Bonsai que puede recomendar este guardián. */
export type ModeloBonsai =
  | "ternary-bonsai-1.7b-onnx"
  | "ternary-bonsai2-2b"
  | "ternary-bonsai2-4b"
  | "ternary-bonsai2-9b"
  | "ternary-bonsai2.5-27b";

/** Runtime con el que se sirve cada modelo. */
export type RuntimeBonsai = "webgpu-onnx" | "llama-cpp";

/** Banda de RAM libre y el modelo de Bonsai que en ella cabe. */
export interface RangoBonsai {
  /** Límite inferior de RAM libre del rango, en MB. */
  desdeMB: number;
  /** El límite inferior es exclusivo (solo el rango del 27B: «>10000 MB»). */
  desdeExclusivo: boolean;
  /** Límite superior de RAM libre del rango, en MB; `null` = sin tope. */
  hastaMB: number | null;
  /** El límite superior es exclusivo (por defecto true). */
  hastaExclusivo: boolean;
  /** Modelo recomendado en esta banda. */
  modelo: ModeloBonsai;
  /** Nombre para textos de interfaz. */
  nombre: string;
  /** Runtime con el que se sirve. */
  runtime: RuntimeBonsai;
}

/**
 * Bandas de RAM libre, de la más ligera a la más pesada.
 *
 * Regla de bordes (la tarea escribe «4000-10000 MB (9B)» y «>10000 MB (27B)»):
 * el 9B incluye los 10 000 MB exactos y el 27B empieza POR ENCIMA de 10 000.
 * Los demás bordes (500, 1500, 4000) son inclusivos por abajo y exclusivos por
 * arriba: 500 ⇒ 2B, 1500 ⇒ 4B, 4000 ⇒ 9B.
 */
export const RANGOS_BONSAI: readonly RangoBonsai[] = [
  { desdeMB: 0, desdeExclusivo: false, hastaMB: 500, hastaExclusivo: true,
    modelo: "ternary-bonsai-1.7b-onnx", nombre: "Ternary Bonsai 1.7B (ONNX WebGPU)", runtime: "webgpu-onnx" },
  { desdeMB: 500, desdeExclusivo: false, hastaMB: 1500, hastaExclusivo: true,
    modelo: "ternary-bonsai2-2b", nombre: "Ternary Bonsai 2 2B", runtime: "llama-cpp" },
  { desdeMB: 1500, desdeExclusivo: false, hastaMB: 4000, hastaExclusivo: true,
    modelo: "ternary-bonsai2-4b", nombre: "Ternary Bonsai 2 4B", runtime: "llama-cpp" },
  { desdeMB: 4000, desdeExclusivo: false, hastaMB: 10000, hastaExclusivo: false,
    modelo: "ternary-bonsai2-9b", nombre: "Ternary Bonsai 2 9B", runtime: "llama-cpp" },
  { desdeMB: 10000, desdeExclusivo: true, hastaMB: null, hastaExclusivo: true,
    modelo: "ternary-bonsai2.5-27b", nombre: "Ternary Bonsai 2.5 27B", runtime: "llama-cpp" },
];

/** ¿La RAM libre cae dentro de la banda? */
export function esRangoBonsai(rango: RangoBonsai, freeMemoryMB: number): boolean {
  const libre = normalizarMemoriaMB(freeMemoryMB);
  const desdeOk = rango.desdeExclusivo ? libre > rango.desdeMB : libre >= rango.desdeMB;
  if (!desdeOk) return false;
  if (rango.hastaMB === null) return true;
  return rango.hastaExclusivo ? libre < rango.hastaMB : libre <= rango.hastaMB;
}

/**
 * Banda de Bonsai que corresponde a la RAM libre. Si la medida es sucia
 * (negativa, `NaN`, infinita) se trata como 0 MB: el modelo más ligero.
 */
export function rangoBonsaiPara(freeMemoryMB: number): RangoBonsai {
  const encontrado = RANGOS_BONSAI.find((rango) => esRangoBonsai(rango, freeMemoryMB));
  return encontrado ?? RANGOS_BONSAI[0];
}

/**
 * Modelo de Bonsai recomendado para la RAM libre: con menos de 500 MB el
 * 1.7B en ONNX, de 500 a 1500 MB el 2B, de 1500 a 4000 MB el 4B, de 4000 a
 * 10 000 MB el 9B y por encima de 10 000 MB el 27B.
 */
export function getRecommendedBonsaiModel(freeMemoryMB: number): ModeloBonsai {
  return rangoBonsaiPara(freeMemoryMB).modelo;
}

/** Explicación honesta en español, con la RAM medida y la presión de memoria. */
export function explicarBonsai(freeMemoryMB: number): string {
  const rango = rangoBonsaiPara(freeMemoryMB);
  const libre = normalizarMemoriaMB(freeMemoryMB);
  return `Con ${describirMemoria(libre)} libres de RAM (presión ${presionMemoria(libre)}) la versión de Bonsai que cabe es ${rango.nombre}.`;
}
