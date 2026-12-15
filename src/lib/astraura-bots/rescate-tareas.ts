// Bots de Astraura · RESCATE DE TAREAS (BOT1214C · astraura-bots-fuentes-extra.md P4).
// PURO: sin React, red, `node:*`, reloj real ni azar.

export type EstadoTareaAtascada = "en-cola" | "en-arranque" | "en-curso" | "hecha" | "fallida";

export interface TareaRescatable {
  id: string;
  estado: EstadoTareaAtascada;
  desde: number;
  intentos: number;
  motivo?: string;
}

export interface AccionRescate {
  id: string;
  accion: "fallar-sin-reintento" | "recoger" | "reintentar" | "fallar-por-intentos" | "ninguna";
  motivo?: string;
}

export const UMBRAL_ARRANQUE_MS = 10 * 60 * 1000; // 10 min
export const UMBRAL_COLA_MS = 60 * 1000; // 60 s
export const MAX_INTENTOS = 3;

export function clasificarAtascadas(tareas: readonly TareaRescatable[], ahora: number): readonly AccionRescate[] {
  return tareas.map((t): AccionRescate => {
    const duracion = ahora - t.desde;
    if (t.estado === "en-arranque" && duracion > UMBRAL_ARRANQUE_MS) {
      return { id: t.id, accion: "fallar-sin-reintento", motivo: "arranque-atascado" };
    }
    if (t.estado === "en-cola" && duracion > UMBRAL_COLA_MS) {
      return { id: t.id, accion: "recoger" };
    }
    return { id: t.id, accion: "ninguna" };
  });
}

export function aplicarRescate(
  tareas: readonly TareaRescatable[],
  acciones: readonly AccionRescate[],
  ahora: number
): readonly TareaRescatable[] {
  const mapaAcciones = new Map(acciones.map((a) => [a.id, a]));
  return tareas.map((t): TareaRescatable => {
    const accion = mapaAcciones.get(t.id);
    if (!accion || accion.accion === "ninguna") {
      return { ...t };
    }
    if (accion.accion === "fallar-sin-reintento") {
      return { ...t, estado: "fallida", desde: ahora, motivo: accion.motivo ?? "arranque-atascado" };
    }
    if (accion.accion === "recoger") {
      const intentos = t.intentos + 1;
      if (intentos > MAX_INTENTOS) {
        return { ...t, estado: "fallida", desde: ahora, intentos, motivo: "sin-intentos" };
      }
      return { ...t, estado: "en-arranque", desde: ahora, intentos };
    }
    return { ...t };
  });
}
