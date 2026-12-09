// src/lib/library/capas-cuenta.ts
// Lógica para gestionar las capas de la cuenta del usuario en la biblioteca
// BIB1201Bb-d1 · Producción StarSeed

"use client";

import { createClient } from "@/utils/supabase/client";
import { uidActual } from "@/lib/consumo/usuario";

export interface CapaCuenta {
  id: string;
  nombre: string;
  manifiestoUrl: string;
  tipo: "maggabox" | "drive" | "ambas" | "difiere";
  ultimaSinc: string;
}

export interface PunteroCapa {
  id: string;
  nombre: string;
  nodo: string;
  rutaRelativa: string;
  driveId: string;
  canal: string;
}

export async function fetchCapasCuenta(userId: string): Promise<CapaCuenta[]> {
  return [];
}

export async function registrarPunteroCapa(userId: string, puntero: PunteroCapa): Promise<void> {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return;
  await supabase
    .from("entity_state")
    .upsert(
      {
        owner_kind: "user",
        owner_id: user.id,
        key: "library-capas",
        value: puntero as object,
      },
      { onConflict: "owner_kind,owner_id,key" }
    );
}

export function validarManifiesto(data: any): boolean {
  if (!data || typeof data !== "object") return false;
  return Array.isArray(data.categorias);
}
