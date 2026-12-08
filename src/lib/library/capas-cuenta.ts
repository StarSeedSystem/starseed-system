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

/** Obtiene las capas registradas para el usuario actual. */
export async function fetchCapasCuenta(userId: string): Promise<CapaCuenta[]> {
  // Punteros a entidad_state(user:<uid>,'library-capas')
  // Simulado por ahora hasta cableado real
  return [];
}

/** Valida la estructura de un manifiesto de capa. */
export function validarManifiesto(data: any): boolean {
  if (!data || typeof data !== "object") return false;
  return Array.isArray(data.categorias);
}
