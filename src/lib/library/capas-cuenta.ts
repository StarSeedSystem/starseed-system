"use client";

// Capas de mi cuenta — registro por cuenta y árbol de capas (BIB1201B).
// En Supabase (entity_state) solo se guardan PUNTEROS de cada capa; el árbol
// y los archivos se leen en vivo del manifiesto.json de la capa.

import type { EntityRef } from "@/lib/sync/entity-state";
import {
  getEntityState,
  setEntityState,
} from "@/lib/sync/entity-state";

/** Nodo donde vive la capa. */
export type NodoCapa = "maggabox" | "neurona";

/** Origen de un archivo dentro de la capa. */
export type OrigenArchivo = "maggabox" | "drive" | "ambos";

/** Estado de disponibilidad de un archivo. */
export type EstadoArchivo = "en-linea" | "fuera-de-linea" | "difiere";

/** Insignia que se muestra junto a cada archivo. */
export type Insignia = "maggabox" | "drive" | "ambos" | "difiere" | "fuera-de-linea";

export interface CapaCuenta {
  id: string;
  nombre: string;
  nodo: NodoCapa;
  /** Ruta relativa dentro del nodo (puntero, nunca contenido privado). */
  rutaRelativa: string;
  /** Id de la carpeta raíz de Drive (puntero). */
  driveCarpetaRaizId: string;
  /** Canal de MetaGenesis que administra la capa. */
  canal: string;
  version?: string;
  actualizado?: string;
}

export interface ArchivoCapa {
  id: string;
  nombre: string;
  tipo: string;
  tamano?: number;
  sha256?: string;
  driveId?: string;
  origen: OrigenArchivo;
  estado: EstadoArchivo;
  enlaceDrive?: string;
  rutaDescarga?: string;
}

export interface EtapaCapa {
  id: string;
  nombre: string;
  archivos: ArchivoCapa[];
}

export interface ProyectoCapa {
  id: string;
  nombre: string;
  etapas: EtapaCapa[];
}

export interface CategoriaCapa {
  id: string;
  nombre: string;
  proyectos: ProyectoCapa[];
}

export interface ArbolCapa {
  capa: CapaCuenta;
  categorias: CategoriaCapa[];
  actualizado: string;
  fuente: "nodo" | "drive" | "ninguna";
  error?: string;
}

interface ManifiestoCapaCrudo {
  version?: number;
  actualizado?: string;
  capa?: CapaCuenta;
  arbol?: { categorias?: CategoriaCapa[] };
}

/** Clave de entity_state por cuenta. */
const CLAVE_CAPAS = "library-capas";

/** Semilla obligatoria: «Producción StarSeed». */
export const CAPA_PRODUCCION_STARSEED: CapaCuenta = {
  id: "produccion-starseed",
  nombre: "Producción StarSeed",
  nodo: "maggabox",
  rutaRelativa: "capas_privadas/maggasukha/produccion-starseed",
  driveCarpetaRaizId: "1VdO_wGAMjJM4bGoIRIF_WovlZyYMuwqY",
  canal: "Producción audiovisual · diseño",
};

export function capasPorDefecto(): CapaCuenta[] {
  return [CAPA_PRODUCCION_STARSEED];
}

export function refCapasCuenta(uid: string): EntityRef {
  return { kind: "user", id: uid };
}

export async function leerCapasCuenta(uid: string): Promise<CapaCuenta[]> {
  const row = await getEntityState<CapaCuenta[]>(refCapasCuenta(uid), CLAVE_CAPAS);
  if (!row?.value) return [];
  const capas = row.value as CapaCuenta[];
  return Array.isArray(capas) ? capas : [];
}

export async function registrarCapasCuenta(uid: string, capas: CapaCuenta[]): Promise<boolean> {
  const row = await setEntityState<CapaCuenta[]>(refCapasCuenta(uid), CLAVE_CAPAS, capas);
  return row !== null;
}

/** Insignia de un archivo (pura). */
export function insigniaDe(archivo: ArchivoCapa): Insignia {
  if (archivo.estado === "fuera-de-linea") return "fuera-de-linea";
  if (archivo.estado === "difiere") return "difiere";
  if (archivo.origen === "ambos") return "ambos";
  if (archivo.origen === "drive") return "drive";
  return "maggabox";
}

/** Etiqueta legible de una insignia (pura, español). */
export function labelInsignia(i: Insignia): string {
  switch (i) {
    case "maggabox":
      return "Maggabox";
    case "drive":
      return "Drive";
    case "ambos":
      return "En ambos";
    case "difiere":
      return "Difiere";
    case "fuera-de-linea":
      return "Fuera de línea";
  }
}

/** Clase de color de una insignia (pura). */
export function colorInsignia(i: Insignia): string {
  switch (i) {
    case "maggabox":
      return "border-cyan-400/40 text-cyan-300";
    case "drive":
      return "border-blue-400/40 text-blue-300";
    case "ambos":
      return "border-emerald-400/40 text-emerald-300";
    case "difiere":
      return "border-amber-400/40 text-amber-300";
    case "fuera-de-linea":
      return "border-rose-400/40 text-rose-300";
  }
}

/** Construye el árbol a partir del manifiesto crudo de la capa (puro). */
export function arbolDesdeManifiesto(
  crudo: ManifiestoCapaCrudo | null,
  capa: CapaCuenta,
): ArbolCapa {
  if (!crudo) {
    return {
      capa,
      categorias: [],
      actualizado: new Date().toISOString(),
      fuente: "ninguna",
      error: "No hay manifiesto de la capa.",
    };
  }
  const categorias = Array.isArray(crudo.arbol?.categorias)
    ? crudo.arbol.categorias
    : [];
  return {
    capa,
    categorias,
    actualizado: crudo.actualizado || new Date().toISOString(),
    fuente: crudo.arbol ? "nodo" : "ninguna",
  };
}
