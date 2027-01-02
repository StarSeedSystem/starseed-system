/**
 * Nombres accesibles de los controles de Cerebros que solo muestran un icono.
 * Módulo puro: lo usa el panel (cliente) y se prueba sin red ni DOM.
 */

/** Nombre del botón que elimina un cerebro: la acción y cuál. */
export function nombreBotonEliminarCerebro(nombre: string): string {
  const limpio = nombre.trim();
  return limpio ? `Eliminar cerebro «${limpio}»` : "Eliminar cerebro sin nombre";
}
