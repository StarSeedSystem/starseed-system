// Bots/dots de Astraura · Rescate de tareas atascadas (BOT1214C · P4).
// PURO: sin React, red, `node:*`, reloj ni azar.
import type { EstadoTarea } from "./tipos";

export type EstadoTareaConRescate = EstadoTarea | "en-cola" | "en-arranque" | "fallida";

export interface TareaRescatable {
  readonly id: string;
  readonly estado: string;
  readonly desde: number;
  readonly intentos: number;
  readonly motivo?: string;
  readonly [key: string]: unknown;
}

export type AccionRescate = "fallar-sin-reintento" | "recoger" | "ninguna";

export interface ClasificacionRescate {
  readonly tareaId: string;
  readonly accion: AccionRescate;
  readonly motivo?: string;
}

export const UMBRAL_ARRANQUE_MS = 10 * 60 * 1000; // 10 min
export const UMBRAL_COLA_MS = 60 * 1000; // 60 s
export const MAX_INTENTOS = 3;

export function clasificarAtascada(tarea: TareaRescatable, ahora: number): ClasificacionRescate {
  const diff = ahora - tarea.desde;
  if (tarea.estado === "en-arranque" && diff > UMBRAL_ARRANQUE_MS) {
    return { tareaId: tarea.id, accion: "fallar-sin-reintento", motivo: "arranque-atascado" };
  }
  if (tarea.estado === "en-cola" && diff > UMBRAL_COLA_MS) {
    return { tareaId: tarea.id, accion: "recoger" };
  }
  return { tareaId: tarea.id, accion: "ninguna" };
}

export function clasificarAtascadas(tareas: readonly TareaRescatable[], ahora: number): readonly ClasificacionRescate[] {
  return tareas.map((t) => clasificarAtascada(t, ahora));
}

export function aplicarRescate(
  tareas: readonly TareaRescatable[],
  acciones: readonly ClasificacionRescate[],
  ahora: number
): readonly TareaRescatable[] {
  const mapaAcciones = new Map(acciones.map((a) => [a.tareaId, a]));
  return tareas.map((t) => {
    const acc = mapaAcciones.get(t.id);
    if (!acc || acc.accion === "ninguna") {
      return { ...t };
    }
    if (acc.accion === "fallar-sin-reintento") {
      return {
        ...t,
        estado: "fallida",
        motivo: acc.motivo ?? "arranque-atascado",
        desde: ahora,
      };
    }
    if (acc.accion === "recoger") {
      const intentos = t.intentos + 1;
      if (intentos > MAX_INTENTOS) {
        return {
          ...t,
          estado: "fallida",
          motivo: "sin-intentos",
          intentos,
          desde: ahora,
        };
      }
      return {
        ...t,
        estado: "en-arranque",
        intentos,
        desde: ahora,
      };
    }
    return { ...t };
  });
}
