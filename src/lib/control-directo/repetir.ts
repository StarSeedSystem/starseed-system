/**
 * Repetir una sesión guardada en ensayo.
 *
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar):
 * `src/freefall/cli.py` (`replay`), vectores: `tests/test_replay.py`, `tests/test_replay_path.py`,
 * `tests/test_replay_tail.py`, `tests/test_replay_bom.py`.
 */

import { crearControlDirecto, type ControlDirecto } from "./crear-control";
import { crearPlanificadorFalso, type PlanificadorFalso } from "./sesion";
import type { LineaPlan, ResultadoSesion, EstadoFinal } from "./sesion";

export interface RegistroSesion {
  /** La petición original que generó la sesión. */
  peticion: string;
  /** El plan visible de la sesión original (cada línea con su veredicto). */
  plan: LineaPlan[];
  /** Cómo terminó la sesión original. */
  final: EstadoFinal;
  /** Resumen de `done` o lo último que dijo el modelo en `asked`. */
  resumen?: string;
  /** Turnos que duró la sesión original. */
  turnos: number;
  /** El modo en el que corrió la sesión original (se ignora: la repetición SIEMPRE es en ensayo). */
  modoOriginal?: string;
}

export interface OpcionesRepetir {
  /** Contexto de compuerta adicional (permiso por función, destino, agente prestado…). */
  contextoCompuerta?: Record<string, unknown>;
  /** Cuadro de pantalla (píxeles) donde caen las coordenadas. */
  cuadro?: { ancho: number; alto: number; puntero?: [number, number] | null };
  /** Plataforma del destino (zoom, atajos y tecla Delete). */
  plataforma?: "macos" | "linux" | "windows";
  /** Neurona destino (para el cerrojo). */
  neurona?: string;
  /** Reloj en ms (por defecto `performance.now()`). */
  reloj?: () => number;
}

function extraerLineasPorTurno(plan: LineaPlan[]): string[][] {
  const porTurno: Map<number, string[]> = new Map();
  for (const linea of plan) {
    if (!porTurno.has(linea.turno)) {
      porTurno.set(linea.turno, []);
    }
    porTurno.get(linea.turno)!.push(linea.linea);
  }
  return Array.from(porTurno.entries())
    .sort(([a], [b]) => a - b)
    .map(([, lineas]) => lineas);
}

function marcaTextoNoGuardado(lineas: string[]): string[] {
  return lineas.map((l) => {
    const p = l.trimStart();
    if (/^type(\s|$)/.test(p) && !/^type\s+["'`]/.test(p)) {
      return `${l}  // texto no guardado`;
    }
    return l;
  });
}

/**
 * Reconstruye el guion de líneas del planificador por turno y corre una sesión **siempre en ensayo**
 * (aunque pidan otro modo) con esos turnos; devuelve el plan con veredicto para compararlo con el original.
 * Las líneas `type` cuyo texto no se guardó se marcan «texto no guardado» y no se inventan.
 */
export async function repetirEnEnsayo(
  registro: RegistroSesion,
  opciones: OpcionesRepetir = {}
): Promise<ResultadoSesion> {
  const lineasPorTurno = extraerLineasPorTurno(registro.plan);
  const guion = lineasPorTurno.map(marcaTextoNoGuardado);

  const planificador = crearPlanificadorFalso(guion) as PlanificadorFalso;

  const control = crearControlDirecto({
    planificador,
    modo: "ensayo",
    nivelDestino: "controlar",
    destino: "os",
    cuadro: opciones.cuadro ?? { ancho: 800, alto: 600 },
    plataforma: opciones.plataforma,
    neurona: opciones.neurona,
    reloj: opciones.reloj,
    contextoCompuerta: opciones.contextoCompuerta,
    bloqueos: undefined,
  });

  const resultado = await control.ejecutar(registro.peticion);

  resultado.plan = resultado.plan.map((linea) => {
    if (linea.linea.includes("texto no guardado")) {
      return { ...linea, veredicto: "rechazada" as const, ejecutada: false };
    }
    return linea;
  });

  return resultado;
}