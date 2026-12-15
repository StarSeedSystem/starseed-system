// Bots/dots de Astraura · RUTINAS PROGRAMADAS (BKL1214).
// Módulo PURO: sin red, sin disco, sin reloj propio (el tiempo entra por parámetro).
import type { Bot } from "./tipos";

/** Intervalo mínimo entre ejecuciones: 15 minutos en milisegundos. */
export const MIN_CADA_MS = 15 * 60 * 1000;
/** Tope de rutinas activas por cuenta. */
export const MAX_RUTINAS_ACTIVAS = 20;
/** Margen de retraso permitido antes de saltar una ejecución: 15 minutos. */
export const MARGEN_RETRASO_MS = 15 * 60 * 1000;
/** Fallos seguidos que provocan pausa automática. */
export const FALLOS_PAUSA = 3;

/** Resultado de `debeEjecutar`. */
export type ResultadoEjecucion = true | false | "saltar";

/** Rutina programada de un bot. */
export interface Rutina {
  /** Identificador único de la rutina. */
  id: string;
  /** Bot al que pertenece la rutina. */
  bot: Bot;
  /** Intervalo entre ejecuciones en milisegundos (≥ MIN_CADA_MS). */
  cadaMs: number;
  /** Marca de tiempo de la última ejecución (0 = nunca). */
  ultimaEjecucion: number;
  /** Número de fallos consecutivos. */
  fallosSeguidos: number;
  /** Si la rutina está pausada. */
  pausada: boolean;
  /** Si ya se avisó de la pausa (para no repetir el aviso). */
  aviso?: boolean;
}

/** Argumentos para crear una rutina. */
export interface ArgsCrearRutina {
  id: string;
  bot: Bot;
  cadaMs: number;
  ultimaEjecucion?: number;
  fallosSeguidos?: number;
  pausada?: boolean;
  aviso?: boolean;
}

/** Crea una rutina validando el intervalo mínimo. */
export function crearRutina(args: ArgsCrearRutina): Rutina | { problemas: string[] } {
  const problemas: string[] = [];
  if (args.cadaMs < MIN_CADA_MS) {
    problemas.push(`El intervalo debe ser de al menos ${MIN_CADA_MS / 60000} minutos.`);
  }
  if (problemas.length > 0) return { problemas };
  return {
    id: args.id,
    bot: args.bot,
    cadaMs: args.cadaMs,
    ultimaEjecucion: args.ultimaEjecucion ?? 0,
    fallosSeguidos: args.fallosSeguidos ?? 0,
    pausada: args.pausada ?? false,
    aviso: args.aviso ?? false,
  };
}

/** Devuelve true si se puede activar otra rutina para esta cuenta (máx. MAX_RUTINAS_ACTIVAS). */
export function puedeActivar(rutinas: readonly Rutina[], cuentaId: string): boolean {
  const activas = rutinas.filter((r) => r.bot.dueno.cuentaId === cuentaId && !r.pausada);
  return activas.length < MAX_RUTINAS_ACTIVAS;
}

/**
 * Decide si una rutina debe ejecutarse ahora.
 * - false: está pausada.
 * - "saltar": pasó más de MARGEN_RETRASO_MS desde la hora prevista.
 * - true: toca ejecutar.
 */
export function debeEjecutar(rutina: Rutina, ahora: number): ResultadoEjecucion {
  if (rutina.pausada) return false;
  if (rutina.ultimaEjecucion === 0) return true;
  const proxima = rutina.ultimaEjecucion + rutina.cadaMs;
  if (ahora - proxima > MARGEN_RETRASO_MS) return "saltar";
  return ahora >= proxima;
}

/** Argumentos para registrar el resultado de una ejecución. */
export interface ArgsRegistrarResultado {
  ok: boolean;
  necesitaPersona?: boolean;
}

/**
 * Registra el resultado de una ejecución y actualiza la rutina.
 * - Si ok=false: incrementa fallosSeguidos; si llega a FALLOS_PAUSA → pausa y avisa una vez.
 * - Si necesitaPersona=true: pausa de inmediato y avisa una vez.
 * - Si ok=true: pone fallosSeguidos a 0 y reactiva la rutina si estaba pausada; aviso se conserva.
 */
export function registrarResultado(
  rutina: Rutina,
  args: ArgsRegistrarResultado,
  ahora: number,
): Rutina {
  const { ok, necesitaPersona = false } = args;
  if (ok) {
    return { ...rutina, fallosSeguidos: 0, ultimaEjecucion: ahora, pausada: false, aviso: rutina.aviso };
  }
  const nuevosFallos = rutina.fallosSeguidos + 1;
  const debePausar = nuevosFallos >= FALLOS_PAUSA || necesitaPersona;
  const yaAviso = rutina.aviso === true;
  if (debePausar && !yaAviso) {
    return { ...rutina, fallosSeguidos: nuevosFallos, pausada: true, aviso: true };
  }
  if (debePausar && yaAviso) {
    return { ...rutina, fallosSeguidos: nuevosFallos, pausada: true, aviso: true };
  }
  return { ...rutina, fallosSeguidos: nuevosFallos };
}
