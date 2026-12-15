/**
 * Bots/dots de Astraura · RESCATE DE TAREAS ATASCADAS (BOT1214C · BKL1214).
 * Patrón P4 de `architecture/astraura-bots-fuentes-extra.md` §6: la fila existe antes de lanzar y
 * nada se pierde — lo «en-arranque» más de 10 min se da por fallido SIN reintentar (puede estar
 * corriendo); lo «en-cola» más de 60 s se recoge y arranca, con máximo 3 intentos. PURO: sin
 * React, sin red, sin `node:*`, sin reloj (el tiempo entra como argumento `ahora`).
 */

export type EstadoRescate = "en-cola" | "en-arranque" | "en-curso" | "hecha" | "fallida";
export type MotivoFallo = "arranque-atascado" | "sin-intentos";

export interface Tarea {
  id: string;
  estado: EstadoRescate;
  /** Marca de tiempo (ms) del momento en que entró en su estado actual. */
  desde: number;
  intentos: number;
  /** Solo en tareas `fallida`: por qué se dio por perdida. */
  motivo?: MotivoFallo;
}

export type AccionRescate = "fallar-sin-reintento" | "recoger";

/** Umbrales del rescate: 10 min en arranque, 60 s en cola, máximo 3 intentos. */
export const EN_ARRANQUE_MAX_MS = 10 * 60 * 1000;
export const EN_COLA_MAX_MS = 60 * 1000;
export const MAX_INTENTOS = 3;

/** Marca de tiempo (ms) del momento en que entró en su estado actual. */
export function clasificarAtascadas(tareas: readonly Tarea[], ahora: number): Map<string, AccionRescate> {
  const acciones = new Map<string, AccionRescate>();
  for (const t of tareas) {
    if (t.estado === "en-arranque" && ahora - t.desde > EN_ARRANQUE_MAX_MS) {
      acciones.set(t.id, "fallar-sin-reintento");
    } else if (t.estado === "en-cola" && ahora - t.desde > EN_COLA_MAX_MS) {
      acciones.set(t.id, "recoger");
    }
  }
  return acciones;
}

/**
 * Devuelve tareas NUEVAS (sin mutar la entrada) con el rescate aplicado. Cada acción solo toca a
 * la tarea que está en el estado que la origina (recoger → en-cola; fallar → en-arranque), así
 * aplicarlo dos veces seguidas no cambia nada más. Al cuarto intento: fallida, motivo
 * «sin-intentos».
 */
export function aplicarRescate(
  tareas: readonly Tarea[],
  acciones: ReadonlyMap<string, AccionRescate>,
  ahora: number,
): Tarea[] {
  return tareas.map((t) => {
    if (acciones.get(t.id) === "fallar-sin-reintento" && t.estado === "en-arranque") {
      return { ...t, estado: "fallida", motivo: "arranque-atascado" };
    }
    if (acciones.get(t.id) === "recoger" && t.estado === "en-cola") {
      if (t.intentos >= MAX_INTENTOS) {
        return { ...t, estado: "fallida", motivo: "sin-intentos" };
      }
      return { ...t, estado: "en-arranque", desde: ahora, intentos: t.intentos + 1 };
    }
    return t;
  });
}
