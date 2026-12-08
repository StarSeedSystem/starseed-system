// src/lib/library/capas-cuenta.ts
// Lógica para gestionar las capas de la cuenta del usuario en la biblioteca
// BIB1201Bb-d1 · Producción StarSeed

import { EntityRef, getEntityState } from "@/lib/sync/entity-state";

export interface CapaCuenta {
  id: string;
  nombre: string;
  manifiestoUrl: string;
  tipo: "maggabox" | "drive" | "ambas" | "difiere";
  ultimaSinc: string;
}

const SEED_CAPA_PRODUCCION: CapaCuenta = {
  id: "produccion-starseed",
  nombre: "Producción StarSeed",
  manifiestoUrl: "/capas/produccion-starseed/manifiesto.json",
  tipo: "maggabox",
  ultimaSinc: new Date().toISOString(),
};

export async function fetchCapasCuenta(userId: string): Promise<CapaCuenta[]> {
  const ref: EntityRef = { kind: "user", id: userId };
  const row = await getEntityState<CapaCuenta[]>(ref, "library-capas");
  if (!row || !row.value) {
    return [SEED_CAPA_PRODUCCION];
  }
  return row.value;
}

export function validarManifiesto(data: unknown): boolean {
  if (!data || typeof data !== "object") return false;
  const obj = data as Record<string, unknown>;
  return Array.isArray(obj.categorias);
}
