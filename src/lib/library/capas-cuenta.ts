// src/lib/library/capas-cuenta.ts
// Lógica para gestionar las capas de la cuenta del usuario en la biblioteca
// BIB1201B · Producción StarSeed

import { uidActual } from "@/lib/consumo/usuario";
import {
  getEntityState,
  setEntityState,
  type EntityRef,
} from "@/lib/sync/entity-state";

export interface ArchivoManifiesto {
  id: string;
  nombre: string;
  ruta: string;
  medio?: "maggabox" | "drive" | "ambas" | "difiere";
  tamano?: number;
  mtime?: string;
  sha256?: string;
}

export interface EtapaManifiesto {
  id: string;
  nombre: string;
  archivos: ArchivoManifiesto[];
}

export interface ProyectoManifiesto {
  id: string;
  nombre: string;
  etapas: Record<string, EtapaManifiesto>;
}

export interface ManifiestoCapa {
  version: number;
  generado: string;
  categorias: Record<string, ProyectoManifiesto>;
}

export interface CapaCuenta {
  id: string;
  nombre: string;
  manifiestoUrl: string;
  nodo?: string;
  rutaNodo?: string;
  driveFolderId?: string;
  canal?: string;
  tipo: "maggabox" | "drive" | "ambas" | "difiere";
  ultimaSinc: string;
}

const CLAVE_ESTADO = "library-capas";

function usuarioRef(uid: string): EntityRef {
  return { kind: "user", id: uid };
}

export async function fetchCapasCuenta(userId: string = ""): Promise<CapaCuenta[]> {
  const uid = userId || (await uidActual());
  if (!uid) return [];

  try {
    const row = await getEntityState<CapaCuenta[]>(usuarioRef(uid), CLAVE_ESTADO);
    if (!row || !row.value) return [];
    return row.value;
  } catch {
    return [];
  }
}

export async function registrarCapaCuenta(
  userId: string,
  capa: CapaCuenta
): Promise<boolean> {
  const uid = userId || (await uidActual());
  if (!uid) return false;

  try {
    const actual = await fetchCapasCuenta(uid);
    const existente = actual.find((c) => c.id === capa.id);
    const nuevas = existente
      ? actual.filter((c) => c.id !== capa.id).concat(capa)
      : [...actual, capa];
    await setEntityState(usuarioRef(uid), CLAVE_ESTADO, nuevas);
    return true;
  } catch {
    return false;
  }
}

export function validarManifiesto(data: unknown): data is ManifiestoCapa {
  if (!data || typeof data !== "object") return false;
  const m = data as Record<string, unknown>;
  if (typeof m.version !== "number") return false;
  if (typeof m.generado !== "string") return false;
  if (!m.categorias || typeof m.categorias !== "object") return false;

  const cats = m.categorias as Record<string, unknown>;
  for (const [_, proyecto] of Object.entries(cats)) {
    if (!proyecto || typeof proyecto !== "object") return false;
    const p = proyecto as Record<string, unknown>;
    if (typeof p.id !== "string" || typeof p.nombre !== "string" || !p.etapas || typeof p.etapas !== "object") return false;

    const etapas = p.etapas as Record<string, unknown>;
    for (const [_, etapa] of Object.entries(etapas)) {
      if (!etapa || typeof etapa !== "object") return false;
      const e = etapa as Record<string, unknown>;
      if (typeof e.id !== "string" || typeof e.nombre !== "string" || !Array.isArray(e.archivos)) return false;

      for (const archivo of e.archivos) {
        if (!archivo || typeof archivo !== "object") return false;
        const a = archivo as Record<string, unknown>;
        if (typeof a.id !== "string" || typeof a.nombre !== "string" || typeof a.ruta !== "string") return false;
      }
    }
  }
  return true;
}

export function validarManifiestoSinCategorias(data: unknown): boolean {
  return data != null && typeof data === "object" && !("categorias" in data);
}

export function obtenerManifiestoEstandar(data: unknown): ManifiestoCapa | null {
  if (!validarManifiesto(data)) return null;
  return data as ManifiestoCapa;
}

export async function leerManifiestoCapa(
  url: string
): Promise<ManifiestoCapa | null> {
  try {
    const respuesta = await fetch(url);
    if (!respuesta.ok) return null;
    const datos = await respuesta.json();
    return obtenerManifiestoEstandar(datos);
  } catch {
    return null;
  }
}
