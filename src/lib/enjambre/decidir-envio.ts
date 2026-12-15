/**
 * decidir-envio — decide si un envío usa el camino clásico o el enjambre (ENJ1214B · 2026-12-15).
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 * Reglas (architecture/enjambre-datos.md §15):
 *   • 1:1 por camino clásico hasta 8 MiB; encima SIEMPRE enjambre.
 *   • Varios destinatarios: enjambre desde 2.
 *   • Ámbito público → enjambre siempre.
 *   • Ajustes activos ganan a todo.
 */

export const UMBRAL_CLASICO_BYTES = 8 * 1024 * 1024;

import { Ambito } from "./semilla";

export type Camino = "clasico" | "enjambre";

export interface Decision {
  camino: Camino;
  motivo: string;
}

export interface AjustesEnvio {
  activo: boolean;
  soloWifi?: boolean;
}

export interface EntradaEnvio {
  bytes: number;
  destinatarios: number;
  ambito: Ambito;
  ajustes?: AjustesEnvio;
  hayWifi: boolean;
  esActualizacion?: boolean;
}

export function decidirEnvio(e: EntradaEnvio): Decision {
  if (e.bytes === null || !isFinite(e.bytes) || e.bytes < 0) {
    return { camino: "clasico", motivo: "Datos de envío no válidos." };
  }
  if (e.destinatarios < 1) {
    return { camino: "clasico", motivo: "Datos de envío no válidos." };
  }
  if (e.ajustes?.activo === false) {
    return { camino: "clasico", motivo: "El enjambre está apagado." };
  }
  if (e.ajustes?.soloWifi === true && e.hayWifi === false) {
    return { camino: "clasico", motivo: "Sin Wi‑Fi: se usa el envío directo." };
  }
  if (e.ambito === "publico") {
    return { camino: "enjambre", motivo: "Ámbito público: siempre enjambre." };
  }
  if (e.esActualizacion === true) {
    return { camino: "enjambre", motivo: "Es actualización: se usa el enjambre." };
  }
  if (e.destinatarios >= 2) {
    return { camino: "enjambre", motivo: "Múltiples destinatarios: se usa el enjambre." };
  }
  if (e.bytes > UMBRAL_CLASICO_BYTES) {
    return { camino: "enjambre", motivo: "Supera umbral clásico (≥ 8 MiB): se usa el enjambre." };
  }
  return { camino: "clasico", motivo: "Envío directo (clásico)." };
}

export function textoCamino(d: Decision): string {
  return `Se enviará por el enjambre: ${d.motivo}`;
}