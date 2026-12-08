// src/lib/library/capas-cuenta.ts
// Lógica para gestionar las capas de la cuenta del usuario en la biblioteca
// BIB1201Bb-d1 · Producción StarSeed

export interface CapaCuenta {
  id: string;
  nombre: string;
  manifiestoUrl: string; // URL al JSON con la estructura (categorías/proyectos/etapas/archivos)
  tipo: "maggabox" | "drive" | "ambas" | "difiere";
  ultimaSinc: string; // ISO
}

/** Valida la estructura de un manifiesto de capa. */
export function validarManifiesto(data: unknown): boolean {
  if (!data || typeof data !== "object") return false;
  return Array.isArray((data as Record<string, unknown>).categorias);
}
