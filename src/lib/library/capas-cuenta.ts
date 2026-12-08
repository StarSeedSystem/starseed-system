// src/lib/library/capas-cuenta.ts
// Lógica para gestionar las capas de la cuenta del usuario en la biblioteca
// BIB1201Bb-d1 · Producción StarSeed

import { getEntityState, setEntityState, type EntityRef } from "@/lib/sync/entity-state";

export interface CapaCuenta {
  id: string;
  nombre: string;
  manifiestoUrl: string; // URL al JSON con la estructura (categorías/proyectos/etapas/archivos)
  tipo: "maggabox" | "drive" | "ambas" | "difiere";
  ultimaSinc: string; // ISO
}

/** Obtiene las capas registradas para el usuario actual. */
export async function fetchCapasCuenta(userId: string): Promise<CapaCuenta[]> {
  const ref: EntityRef = { kind: "user", id: userId };
  const row = await getEntityState<CapaCuenta[]>(ref, "library-capas");
  return row?.value ?? [];
}

/** Registra o actualiza capas. */
export async function registrarCapas(userId: string, capas: CapaCuenta[]): Promise<void> {
  const ref: EntityRef = { kind: "user", id: userId };
  await setEntityState(ref, "library-capas", capas);
}

/** Valida la estructura de un manifiesto de capa. */
export function validarManifiesto(data: any): boolean {
  if (!data || typeof data !== "object") return false;
  return Array.isArray(data.categorias);
}