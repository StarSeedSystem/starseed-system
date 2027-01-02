/**
 * PSP0102A · Trabajos que un cambio de versión web cortaría a la mitad: archivos entre neuronas, descargas por la malla y
 * pruebas del banco. Quien trabaja lo marca y lo va renovando; el relevo de capa espera mientras haya alguno vivo.
 *
 * Nunca frena las versiones para siempre: cada marca caduca sola si nadie la renueva y un mismo trabajo no cuenta más de
 * `TOPE_TRABAJO_MS` desde que empezó. Puro: sin DOM ni red.
 */

/** Lo máximo que un solo trabajo puede retrasar una versión nueva. */
export const TOPE_TRABAJO_MS = 60 * 60_000;

const trabajos = new Map<string, { desde: number; hasta: number }>();

/** Empieza un trabajo o lo renueva: cuenta como vivo durante `valeMs` más. */
export function marcarTrabajo(id: string, valeMs: number, ahora = Date.now()): void {
  const desde = trabajos.get(id)?.desde ?? ahora;
  trabajos.set(id, { desde, hasta: Math.min(ahora + valeMs, desde + TOPE_TRABAJO_MS) });
}

export function terminarTrabajo(id: string): void {
  trabajos.delete(id);
}

export function hayTrabajoEnMarcha(ahora = Date.now()): boolean {
  for (const t of trabajos.values()) if (t.hasta > ahora) return true;
  return false;
}
