// ═══════════════════════════════════════════════════════════════════════════
// StarSeed OS — Biblioteca · RESEÑAS POR VERSIÓN (cola 1218b)
// ═══════════════════════════════════════════════════════════════════════════

export interface Resena {
  paqueteId: string;
  version: string;
  estrellas: number;
  texto: string;
  autor: string;
  fecha: number;
  editada?: boolean;
}

/** Media de valoraciones de un paquete en una versión concreta. */
export function mediaPorVersion(resenas: Resena[], paqueteId: string, version: string): number | null {
  const filtradas = resenas.filter((r) => r.paqueteId === paqueteId && r.version === version);
  if (filtradas.length === 0) return null;
  const suma = filtradas.reduce((acc, r) => acc + r.estrellas, 0);
  return suma / filtradas.length;
}

/** Media total de valoraciones de un paquete en todas las versiones. */
export function mediaTotal(resenas: Resena[], paqueteId: string): number | null {
  const filtradas = resenas.filter((r) => r.paqueteId === paqueteId);
  if (filtradas.length === 0) return null;
  const suma = filtradas.reduce((acc, r) => acc + r.estrellas, 0);
  return suma / filtradas.length;
}

/** Reseñas de un paquete, opcionalmente filtradas por versión. */
export function resenasDe(resenas: Resena[], paqueteId: string, version?: string): Resena[] {
  return resenas.filter((r) => r.paqueteId === paqueteId && (!version || r.version === version));
}

/** Tu reseña (si existe) de un paquete en una versión específica. */
export function miResena(resenas: Resena[], paqueteId: string, version: string, autor: string): Resena | undefined {
  return resenas.find((r) => r.paqueteId === paqueteId && r.version === version && r.autor === autor);
}
