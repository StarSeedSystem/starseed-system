// Bots/dots de Astraura · RUTINAS programadas con límites y pausa (BKL1214 · 2026-10-11).
// Módulo PURO: sin red, sin disco, sin reloj propio (el tiempo entra por parámetro).
import type { Bot } from "./tipos";

/** Rutina programada de un bot. */
export interface Rutina {
  id: string;
  bot: Pick<Bot, "id" | "dueno">;
  /** Intervalo entre ejecuciones, en milisegundos (mínimo 15 min = 900_000 ms). */
  cadaMs: number;
  /** Marca de tiempo de la última ejecución (ms desde epoch). */
  ultimaEjecucion: number;
  /** Fallos consecutivos sin éxito intermediario. */
  fallosSeguidos: number;
  /** Si la rutina está pausada (por fallos, necesita persona, o manual). */
  pausada: boolean;
  /** Si ya se emitió el aviso de pausa (para no repetirlo). */
  avisoEmitido: boolean;
}

const MIN_CADA_MS = 15 * 60 * 1000; // 15 min
const MAX_RUTINAS_ACTIVAS = 20;
const MARGEN_SALTO_MS = 15 * 60 * 1000; // 15 min de retraso → saltar
const MAX_FALLOS_SEGUIDOS = 3;

export interface ResultadoCrearRutina {
  rutina: Rutina;
}
export interface ProblemasCrear {
  problemas: string[];
}

export function crearRutina(
  args: { id: string; bot: Pick<Bot, "id" | "dueno">; cadaMs: number; ahora: number },
): ResultadoCrearRutina | ProblemasCrear {
  const problemas: string[] = [];
  if (!args.id || !args.id.trim()) problemas.push("Falta el id de la rutina.");
  if (!args.bot?.id) problemas.push("Falta el bot de la rutina.");
  if (args.cadaMs < MIN_CADA_MS) problemas.push(`El intervalo mínimo es ${MIN_CADA_MS} ms (15 min).`);
  if (problemas.length > 0) return { problemas };
  return {
    rutina: {
      id: args.id,
      bot: args.bot,
      cadaMs: args.cadaMs,
      ultimaEjecucion: args.ahora,
      fallosSeguidos: 0,
      pausada: false,
      avisoEmitido: false,
    },
  };
}

export function puedeActivar(rutinas: readonly Rutina[], cuentaId: string): boolean {
  const activas = rutinas.filter((r) => !r.pausada && r.bot.dueno.cuentaId === cuentaId);
  return activas.length <= MAX_RUTINAS_ACTIVAS;
}

export type ResultadoDebeEjecutar = false | "saltar" | true;

export function debeEjecutar(rutina: Rutina, ahora: number): ResultadoDebeEjecutar {
  if (rutina.pausada) return false;
  const proximaEjecucion = rutina.ultimaEjecucion + rutina.cadaMs;
  if (ahora < proximaEjecucion) return false;
  const retraso = ahora - proximaEjecucion;
  if (retraso > MARGEN_SALTO_MS) return "saltar";
  return true;
}

export interface ResultadoRegistrar {
  rutina: Rutina;
  aviso?: string;
}

export function registrarResultado(
  rutina: Rutina,
  resultado: { ok: boolean; necesitaPersona?: boolean },
  ahora: number,
): ResultadoRegistrar {
  const { ok, necesitaPersona = false } = resultado;
  let nuevaRutina = { ...rutina, ultimaEjecucion: ahora };
  let aviso: string | undefined;

  if (ok) {
    nuevaRutina = { ...nuevaRutina, fallosSeguidos: 0 };
  } else {
    nuevaRutina = { ...nuevaRutina, fallosSeguidos: rutina.fallosSeguidos + 1 };
  }

  const debePausar = nuevaRutina.fallosSeguidos >= MAX_FALLOS_SEGUIDOS || necesitaPersona;
  if (debePausar && !nuevaRutina.pausada) {
    nuevaRutina = { ...nuevaRutina, pausada: true };
    if (!nuevaRutina.avisoEmitido) {
      aviso = necesitaPersona
        ? `Rutina «${rutina.id}» pausada: necesita a la persona.`
        : `Rutina «${rutina.id}» pausada tras ${MAX_FALLOS_SEGUIDOS} fallos seguidos.`;
      nuevaRutina = { ...nuevaRutina, avisoEmitido: true };
    }
  }

  return { rutina: nuevaRutina, aviso };
}
