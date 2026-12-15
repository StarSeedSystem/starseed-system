export interface Rutina {
  id: string;
  bot: string;
  cadaMs: number;
  ultimaEjecucion: number | null;
  fallosSeguidos: number;
  pausada: boolean;
}

export interface Resultado {
  ok: boolean;
  necesitaPersona: boolean;
}

export type DecisionEjecucion = 'ejecutar' | 'saltar' | 'esperar';

export const MIN_MS = 15 * 60 * 1000;
export const MAX_RUTINAS = 20;
export const RETRASO_MAX_MS = 15 * 60 * 1000;

export function crearRutina(id: string, bot: string, cadaMs: number): Rutina {
  return {
    id,
    bot,
    cadaMs: Math.max(cadaMs, MIN_MS),
    ultimaEjecucion: null,
    fallosSeguidos: 0,
    pausada: false,
  };
}

export function puedeActivar(rutinas: Rutina[]): boolean {
  const activas = rutinas.filter((r) => !r.pausada);
  return activas.length < MAX_RUTINAS;
}

export function debeEjecutar(rutina: Rutina, ahora: number): DecisionEjecucion {
  if (rutina.pausada) return 'esperar';
  if (rutina.ultimaEjecucion === null) return 'ejecutar';

  const tiempoTranscurrido = ahora - rutina.ultimaEjecucion;
  const tiempoEsperado = rutina.cadaMs;

  if (tiempoTranscurrido < tiempoEsperado) {
    return 'esperar';
  }

  const retraso = tiempoTranscurrido - tiempoEsperado;
  if (retraso > RETRASO_MAX_MS) {
    return 'saltar';
  }

  return 'ejecutar';
}

export interface ActualizacionResultado {
  rutina: Rutina;
  aviso: string | null;
}

export function registrarResultado(
  rutina: Rutina,
  resultado: Resultado,
  ahora: number
): ActualizacionResultado {
  const copia: Rutina = { ...rutina, ultimaEjecucion: ahora };
  let aviso: string | null = null;

  if (resultado.necesitaPersona) {
    if (!copia.pausada) {
      aviso = `Bot ${copia.bot} pausado: requiere intervención de persona.`;
    }
    copia.pausada = true;
    return { rutina: copia, aviso };
  }

  if (resultado.ok) {
    copia.fallosSeguidos = 0;
    return { rutina: copia, aviso: null };
  }

  // Fallo
  copia.fallosSeguidos += 1;
  if (copia.fallosSeguidos >= 3) {
    if (!copia.pausada) {
      aviso = `Bot ${copia.bot} pausado tras 3 fallos seguidos.`;
    }
    copia.pausada = true;
  }

  return { rutina: copia, aviso };
}

