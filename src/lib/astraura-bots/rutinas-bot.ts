// Bots de Astraura · Rutinas programadas con límites, saltos por retraso y pausa por fallos (BOT1214D)
// Módulo PURO: sin red, sin disco, sin procesos y con reloj/almacenes inyectados.

export interface Rutina {
  id: string;
  bot: string;
  cadaMs: number;
  ultimaEjecucion: number;
  fallosSeguidos: number;
  pausada: boolean;
  avisoDado?: boolean;
}

export type ResultadoEjecucion = {
  ok: boolean;
  necesitaPersona?: boolean;
};

export const MIN_CADA_MS = 15 * 60 * 1000; // 15 minutos
export const MAX_RETRASO_MS = 15 * 60 * 1000; // 15 minutos
export const MAX_RUTINAS_ACTIVAS = 20;

const texto = (x: unknown): string => (typeof x === "string" ? x.trim() : "");

export function crearRutina(args: Readonly<Record<string, unknown>>, rutinasExistentes: readonly Rutina[]): Rutina | { problemas: string[] } {
  const problemas: string[] = [];
  const id = texto(args.id);
  const bot = texto(args.bot);
  const cadaMs = typeof args.cadaMs === "number" ? args.cadaMs : Number(args.cadaMs);

  if (!id) problemas.push("Falta el id de la rutina.");
  if (!bot) problemas.push("Falta el bot de la rutina.");
  if (isNaN(cadaMs) || cadaMs < MIN_CADA_MS) {
    problemas.push("El intervalo mínimo es de 15 min.");
  }

  const activas = rutinasExistentes.filter((r) => !r.pausada).length;
  if (activas >= MAX_RUTINAS_ACTIVAS) {
    problemas.push(`No se permiten más de ${MAX_RUTINAS_ACTIVAS} rutinas activas por cuenta.`);
  }

  if (problemas.length > 0) return { problemas };

  const ultimaEjecucion = typeof args.ultimaEjecucion === "number" ? args.ultimaEjecucion : 0;
  const fallosSeguidos = typeof args.fallosSeguidos === "number" ? args.fallosSeguidos : 0;
  const pausada = Boolean(args.pausada);
  const avisoDado = Boolean(args.avisoDado);

  return {
    id,
    bot,
    cadaMs: Math.max(cadaMs, MIN_CADA_MS),
    ultimaEjecucion,
    fallosSeguidos,
    pausada,
    avisoDado,
  };
}

export function puedeActivar(rutinas: readonly Rutina[]): boolean {
  const activas = rutinas.filter((r) => !r.pausada).length;
  return activas < MAX_RUTINAS_ACTIVAS;
}

export function debeEjecutar(rutina: Rutina, ahora: number): boolean | "saltar" {
  if (rutina.pausada) return false;
  const proxima = rutina.ultimaEjecucion + rutina.cadaMs;
  if (ahora < proxima) return false;
  const retraso = ahora - proxima;
  if (retraso > MAX_RETRASO_MS) {
    return "saltar";
  }
  return true;
}

export function registrarResultado(rutina: Rutina, resultado: ResultadoEjecucion, ahora: number): { rutina: Rutina; aviso?: string } {
  const r = { ...rutina, ultimaEjecucion: ahora };
  if (resultado.necesitaPersona) {
    r.pausada = true;
    const aviso = r.avisoDado ? undefined : `La rutina ${r.id} del bot ${r.bot} requiere intervención humana y ha sido pausada.`;
    r.avisoDado = true;
    return { rutina: r, aviso };
  }
  if (resultado.ok) {
    r.fallosSeguidos = 0;
    r.avisoDado = false;
    return { rutina: r };
  }
  r.fallosSeguidos += 1;
  if (r.fallosSeguidos >= 3) {
    r.pausada = true;
    const aviso = r.avisoDado ? undefined : `La rutina ${r.id} del bot ${r.bot} alcanzó 3 fallos seguidos y ha sido pausada.`;
    r.avisoDado = true;
    return { rutina: r, aviso };
  }
  return { rutina: r };
}
