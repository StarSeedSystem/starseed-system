/**
 * Bots/dots de Astraura · PREGUNTA DE PERMISO CON CADUCIDAD (BOT1214B).
 *
 * Una pregunta de permiso que vence y cae en «denegada» si no se responde.
 * Módulo PURO: sin red, sin disco, sin reloj propio (el tiempo entra por parámetro).
 */

export interface PreguntaPermiso {
  id: string;
  cuenta: string;
  bot: string;
  accion: string;
  estado: "pendiente" | "permitida" | "denegada";
  venceEn: number;
  esperaMs: number;
  creadoEn: number;
}

export interface RespuestaPregunta {
  quien: string;
  cuenta: string;
  decision: "permitir" | "denegar";
  ahora: number;
}

export interface RegistroPregunta {
  id: string;
  bot: string;
  accion: string;
  estado: "pendiente" | "permitida" | "denegada";
  esperaMs: number;
}

export const ESPERA_MAX_MS = 115_000;
export const ESPERA_DEFECTO_MS = 110_000;

export function crearPregunta(
  args: Readonly<{ id: string; cuenta: string; bot: string; accion: string; ahora: number; esperaMs?: number }>,
): PreguntaPermiso {
  const espera = args.esperaMs !== undefined
    ? Math.min(Math.max(0, args.esperaMs), ESPERA_MAX_MS)
    : ESPERA_DEFECTO_MS;
  return {
    id: args.id,
    cuenta: args.cuenta,
    bot: args.bot,
    accion: args.accion,
    estado: "pendiente",
    venceEn: args.ahora + espera,
    esperaMs: espera,
    creadoEn: args.ahora,
  };
}

export function responder(
  pregunta: PreguntaPermiso,
  respuesta: RespuestaPregunta,
): PreguntaPermiso {
  if (respuesta.cuenta !== pregunta.cuenta) {
    return pregunta;
  }
  if (pregunta.estado !== "pendiente") {
    return pregunta;
  }
  if (respuesta.ahora >= pregunta.venceEn) {
    return pregunta;
  }
  return {
    ...pregunta,
    estado: respuesta.decision === "permitir" ? "permitida" : "denegada",
  };
}

export function estadoActual(pregunta: PreguntaPermiso, ahora: number): PreguntaPermiso {
  if (pregunta.estado === "pendiente" && ahora >= pregunta.venceEn) {
    return { ...pregunta, estado: "denegada" };
  }
  return pregunta;
}

export function registro(pregunta: PreguntaPermiso): RegistroPregunta {
  return {
    id: pregunta.id,
    bot: pregunta.bot,
    accion: pregunta.accion,
    estado: pregunta.estado,
    esperaMs: pregunta.esperaMs,
  };
}