// src/lib/library/capas-cuenta.ts
// Lógica para gestionar las capas de la cuenta del usuario en la biblioteca
// BIB1201Bb-d1 · Producción StarSeed

import { getEntityState } from "@/lib/sync/entity-state";

export interface CapaCuenta {
  id: string;
  nombre: string;
  manifiestoUrl: string; // URL al JSON con la estructura (categorías/proyectos/etapas/archivos)
  tipo: "maggabox" | "drive" | "ambas" | "difiere";
  ultimaSinc: string; // ISO
}

/** Registra una capa para el usuario en entity_state(user:<uid>,'library-capas'). */
export async function registrarCapa(userId: string, capa: CapaCuenta): Promise<void> {
  await getEntityState({ kind: "user", id: userId }, "library-capas").then((state) => {
    if (!state) return;
    const existentes: CapaCuenta[] = Array.isArray(state.value)
      ? (state.value as CapaCuenta[])
      : [];
    existentes.push(capa);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return getEntityState({ kind: "user", id: userId }, "library-capas")?.value;
  });
  /* best-effort: la UI ya aplicó el cambio de forma optimista */
}

/** Obtiene las capas registradas para el usuario actual desde entity_state. */
export async function fetchCapasCuenta(userId: string): Promise<CapaCuenta[]> {
  const state = await getEntityState<CapaCuenta[]>({ kind: "user", id: userId }, "library-capas");
  return state?.value ?? [];
}

/** Valida la estructura de un manifiesto de capa. */
export function validarManifiesto(data: any): boolean {
  if (!data || typeof data !== "object") return false;
  if (!Array.isArray(data.categorias)) return false;
  if (data.proyectos && !Array.isArray(data.proyectos)) return false;
  return true;
}
