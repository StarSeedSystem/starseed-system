/**
 * Gestor de gestos que deshabilitan la selección (SEL1128).
 *
 * Varias partes del OS (ventanas, mosaico) añaden `html.ss-gesto` para evitar
 * selección accidental mientras se arrastra. Si una parte lo quita mientras otra
 * sigue arrastrando, la selección vuelve a funcionar y el arrastre se rompe.
 * Este módulo usa un contador por origen para que `ss-gesto` solo desaparezca
 * cuando TODOS los orígenes hayan terminado.
 */

type OrigenGesto = "ventana" | "mosaico" | "otro";

const contadores: Record<OrigenGesto, number> = {
  ventana: 0,
  mosaico: 0,
  otro: 0,
};

const CLASE = "ss-gesto";

function actualizarClase(): void {
  if (typeof document === "undefined") return;
  const total = contadores.ventana + contadores.mosaico + contadores.otro;
  if (total > 0) {
    document.documentElement.classList.add(CLASE);
  } else {
    document.documentElement.classList.remove(CLASE);
  }
}

/** Inicia un gesto que debe deshabilitar la selección. */
export function iniciarGestoSeleccion(origen: OrigenGesto = "otro"): void {
  contadores[origen] = (contadores[origen] ?? 0) + 1;
  actualizarClase();
}

/** Termina un gesto iniciado con `iniciarGestoSeleccion`. */
export function terminarGestoSeleccion(origen: OrigenGesto = "otro"): void {
  contadores[origen] = Math.max(0, (contadores[origen] ?? 1) - 1);
  actualizarClase();
}

/** Fuerza la limpieza total (p. ej. al soltar el puntero fuera de la ventana). */
export function limpiarGestosSeleccion(): void {
  contadores.ventana = 0;
  contadores.mosaico = 0;
  contadores.otro = 0;
  actualizarClase();
}

/** Indica si hay algún gesto activo que deshabilita la selección. */
export function hayGestoActivo(): boolean {
  return contadores.ventana > 0 || contadores.mosaico > 0 || contadores.otro > 0;
}