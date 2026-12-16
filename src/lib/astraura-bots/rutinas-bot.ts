/**
 * Bots/dots de Astraura · RUTINAS programadas con límites y pausa (BKL1214 · astraura-bots-fuentes-extra.md P5).
 *
 * Módulo PURO: sin red, sin disco, sin reloj propio (el tiempo entra como argumento `ahora`).
 */
import type { Bot } from "./tipos";

export const MIN_CADA_MS = 15 * 60 * 1000;
export const MAX_RUTINAS_ACTIVAS = 20;
export const MAX_FALLOS_SEGUIDOS = 3;
export const UMBRAL_SALTAR_MS = 15 * 60 * 1000;

export interface Rutina {
  id: string;
  bot: Pick<Bot, "id" | "dueno">;
  cadaMs: number;
  ultimaEjecucion: number | null;
  fallosSeguidos: number;
  pausada: boolean;
  /** true solo la primera vez que se pausa por fallos o necesitaPersona. */
  aviso: boolean;
}

export interface ResultadoRutina {
  ok: boolean;
  /** Si true, la rutina se pausa de inmediato (p. ej. login caducado, falta credencial). */
  necesitaPersona?: boolean;
}

/** Crea una rutina validando el intervalo mínimo de 15 min. */
export function crearRutina(
  id: string,
  bot: Pick<Bot, "id" | "dueno">,
  cadaMs: number,
): Rutina | { problemas: string[] } {
  const problemas: string[] = [];
  if (!id || !id.trim()) problemas.push("Falta el id de la rutina.");
  if (cadaMs < MIN_CADA_MS) problemas.push(`El intervalo mínimo es ${MIN_CADA_MS / 60000} min.`);
  if (problemas.length > 0) return { problemas };
  return {
    id: id.trim(),
    bot,
    cadaMs,
    ultimaEjecucion: null,
    fallosSeguidos: 0,
    pausada: false,
    aviso: false,
  };
}

/** Devuelve true si la cuenta puede activar otra rutina (máx. 20 activas). */
export function puedeActivar(rutinas: readonly Rutina[], cuentaId: string): boolean {
  const activas = rutinas.filter((r) => !r.pausada && r.bot.dueno.cuentaId === cuentaId);
  return activas.length <= MAX_RUTINAS_ACTIVAS;
}

/**
 * Decide si la rutina debe ejecutarse ahora.
 * - false si está pausada.
 * - 'saltar' si pasó más de 15 min de retraso sobre la hora prevista (no acumula).
 * - true si toca ejecutar.
 */
export function debeEjecutar(rutina: Rutina, ahora: number): boolean | "saltar" {
  if (rutina.pausada) return false;
  if (rutina.ultimaEjecucion === null) return true;
  const proxima = rutina.ultimaEjecucion + rutina.cadaMs;
  if (ahora - proxima > UMBRAL_SALTAR_MS) return "saltar";
  return ahora >= proxima;
}

/**
 * Registra el resultado de una ejecución.
 * - Si ok: fallosSeguidos = 0.
 * - Si !ok: fallosSeguidos++.
 * - Si fallosSeguidos >= 3 O necesitaPersona: pausada = true, aviso = true (solo la primera vez).
 * Devuelve la rutina actualizada.
 */
export function registrarResultado(
  rutina: Rutina,
  resultado: ResultadoRutina,
  ahora: number,
): Rutina {
  if (rutina.pausada) return rutina;

  let fallosSeguidos = rutina.fallosSeguidos;
  let pausada: boolean = rutina.pausada;
  let aviso = rutina.aviso;

  if (resultado.ok) {
    fallosSeguidos = 0;
  } else {
    fallosSeguidos += 1;
    if (fallosSeguidos >= MAX_FALLOS_SEGUIDOS || resultado.necesitaPersona) {
      pausada = true;
      if (!aviso) aviso = true;
    }
  }

  return {
    ...rutina,
    ultimaEjecucion: resultado.ok ? ahora : rutina.ultimaEjecucion,
    fallosSeguidos,
    pausada,
    aviso,
  };
}
