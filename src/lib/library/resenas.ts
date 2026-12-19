/**
 * ═══════════════════════════════════════════════════════════════════════════
 * StarSeed OS — Biblioteca · RESEÑAS POR VERSIÓN
 * ---------------------------------------------------------------------------
 * Reseñas (estrellas y texto) asociadas a una versión específica de un
 * paquete.
 * ═══════════════════════════════════════════════════════════════════════════
 */

export interface Resena {
  paqueteId: string;
  version: string;
  estrellas: 1 | 2 | 3 | 4 | 5;
  texto: string;
  autor: string;
  fecha: number;
  editada?: boolean;
}

/** Calcula la media de estrellas para una lista de reseñas. */
export function calcularMedia(resenas: Resena[]): number | null {
  if (resenas.length === 0) return null;
  const suma = resenas.reduce((acc, r) => acc + r.estrellas, 0);
  return suma / resenas.length;
}

/** Filtra reseñas por paquete e (opcionalmente) versión. */
export function resenasDe(
  resenas: Resena[],
  paqueteId: string,
  version?: string
): Resena[] {
  return resenas.filter(
    (r) => r.paqueteId === paqueteId && (!version || r.version === version)
  );
}
