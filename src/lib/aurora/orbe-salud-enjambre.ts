/**
 * orbe-salud-enjambre — los parámetros de la orbe como SEÑALES DE SALUD del enjambre.
 * ----------------------------------------------------------------------------
 * Idea de la Imaginación diaria (sugerencias-2026-12-14, «canal params de la
 * orbe → telemetría del enjambre»): publicar `turbulence`, `spikiness`,
 * `symmetry`, `hueShift` y `breath` y usarlos como health signals — «turbulence
 * alto → worker atascado». La publicación ya existe (`canal-orbe-params.ts`,
 * tema `orb_params`); aquí vive la LECTURA PURA: de los latidos del enjambre
 * (los mismos que muestra Genesis en sus medidores) al vector que la orbe
 * expresa. Sin `node:*`, sin red, sin reloj: los latidos entran, el vector sale.
 *
 * Semántica acordada (una sola, para que nadie la reinterprete):
 *   · turbulence — fracción de trabajadores ATASCADOS (en fase de trabajo sin
 *     escribir nada ≥ `UMBRAL_ATASCO_S`; el mismo 300 s que el vigilante del
 *     enjambre usa para dar un agente por colgado, `STARSEED_COLGADO_S`).
 *   · spikiness  — cuánto lleva el atasco más viejo: `PICO_SPIKINESS_S` (10 min)
 *     sin escribir = pico 1. Turbulencia dice CUÁNTOS; filo, CUÁNTO TIEMPO.
 *   · symmetry   — consenso: fracción de trabajadores en el estado mayoritario
 *     (al día vs atascados). Todos por igual = 1.
 *   · breath     — actividad viva: fracción de trabajadores no atascados.
 *   · hueShift   — neutro (0.5): sin lectura de salud acordada; queda para quien
 *     la defina. Nunca deriva de la telemetría.
 * Sin latidos (enjambre parado) → reposo: sin turbulencia ni filo, simétrico y
 * sin respiración. Nunca lanza: latidos rotos se cuentan como al día.
 */
import { clampUnit, type QuantumOrbParams } from "./quantum-orb-theme";

/** Latido mínimo que entiende el lector (acepta el `LatidoTarea` de Genesis tal cual). */
export interface LatidoSaludEnjambre {
  fase?: string;
  quietoSegundos?: number;
}

/** Umbral de atasco: el `STARSEED_COLGADO_S` del vigilante del enjambre (300 s). */
export const UMBRAL_ATASCO_S = 300;
/** El atasco más viejo llega a pico completo (`spikiness` 1) a los 10 min. */
export const PICO_SPIKINESS_S = 600;
/** Fases donde la quietud es NORMAL (verificación y cierre): no son atasco. */
const FASES_QUIETAS = new Set(["tsc", "tests", "revision", "integrando", "hecho"]);

export function atascadoSegunSalud(latido: LatidoSaludEnjambre): boolean {
  const fase = (latido?.fase ?? "").trim().toLowerCase();
  if (FASES_QUIETAS.has(fase)) return false;
  return (latido?.quietoSegundos ?? 0) >= UMBRAL_ATASCO_S;
}

export function paramsSaludEnjambre(
  latidos?: readonly LatidoSaludEnjambre[] | null,
): QuantumOrbParams {
  const lista = (latidos ?? []).filter((l): l is LatidoSaludEnjambre => Boolean(l));
  const n = lista.length;
  if (n === 0) return { turbulence: 0, spikiness: 0, symmetry: 1, hueShift: 0.5, breath: 0 };
  const atascos = lista.filter(atascadoSegunSalud);
  const vivos = n - atascos.length;
  const mayoritarios = Math.max(atascos.length, vivos);
  const peor = atascos.reduce((m, l) => Math.max(m, l.quietoSegundos ?? 0), 0);
  return {
    turbulence: clampUnit(atascos.length / n),
    spikiness: clampUnit(peor / PICO_SPIKINESS_S),
    symmetry: clampUnit(mayoritarios / n),
    hueShift: 0.5,
    breath: clampUnit(vivos / n),
  };
}
