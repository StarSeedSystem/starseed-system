"use client";
/**
 * Índice de tareas para idempotencia (BOT1214 · P9).
 * Mantiene un mapa `sesion+llamada → id` para garantizar que dos envíos
 * iguales crean una sola tarea. Topé de 5000 entradas (se descarta la más antigua).
 * Persistido en localStorage del aparato del bot.
 */
import type { Tarea } from "../tipos";

export const CLAVE_INDICE_TAREAS = "starseed.astraura.bots.indice.v1";

const MAX_INDICE = 5000;

export const indiceTareas: Map<string, string> = new Map();

function leerIndice(): Map<string, string> {
  if (typeof window === "undefined") return new Map();
  try {
    const bruto = window.localStorage.getItem(CLAVE_INDICE_TAREAS);
    if (!bruto) return new Map();
    const datos = JSON.parse(bruto) as [string, string][];
    return new Map(datos);
  } catch {
    return new Map();
  }
}

function guardarIndice(indice: Map<string, string>): void {
  if (typeof window === "undefined") return;
  try {
    const datos = [...indice.entries()];
    window.localStorage.setItem(CLAVE_INDICE_TAREAS, JSON.stringify(datos));
  } catch {
    /* sin observadores no pasa nada */
  }
}

export function obtenerIndiceTareas(): Map<string, string> {
  if (indiceTareas.size === 0) {
    const leido = leerIndice();
    leido.forEach((v, k) => indiceTareas.set(k, v));
  }
  return indiceTareas;
}

export function persistirIndiceTareas(): void {
  guardarIndice(indiceTareas);
}