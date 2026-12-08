"use client";

import { currentUserRef, getEntityState, setEntityStateChecked, type EntityRef } from "@/lib/sync/entity-state";
import { listLibrary, readLibrarySnapshot } from "./entity-library";
import { carpetasRemotas } from "@/lib/storage/carpetas-remotas";
import { leerManifiestoDesdeObjeto, validarManifiestoEstricto } from "@/lib/storage/manifiesto";
import { TipoAlmacen, ModalidadAlmacen, ModalidadCarpeta, crearAlmacen, validarManifiestoAlmacen } from "@/lib/almacenes/modelo";
import type { ManifiestoAlmacen } from "@/lib/almacenes/modelo";

export type CapaEstado = "en-linea" | "sin-nodo" | "sin-drive" | "ambos" | "difiere";

export interface CapaPuntero {
  id: string;
  nombre: string;
  categoria: string;
  etapa: string;
  archivo: string;
  origen: "magentabox" | "drive" | "ambos" | "difiere";
  estado: CapaEstado;
  tamanio?: number;
  maggaboxLink?: string;
  driveLink?: string;
}

export interface CapasCuentaState {
  capas: CapaPuntero[];
  últimaActualizacion: string;
  sincronizacion: "en-curso" | "pausa" | "detenida";
  error?: string;
}

const SEED: CapaPuntero = {
  id: "produccion-starseed-semilla",
  nombre: "Producción StarSeed",
  categoria: "produccion",
  etapa: "",
  archivo: "manifiesto.json",
  origen: "ambos",
  estado: "en-linea",
  tamanio: undefined,
  maggaboxLink: "capas_privadas/maggasukha/produccion-starseed",
  driveLink: "1VdO_wGAMjJM4bGoIRIF_WovlZyYMuwqY",
};

export function inicializarCapasCuenta(uid: string): CapasCuentaState {
  return {
    capas: [SEED],
    últimaActualizacion: new Date().toISOString(),
    sincronizacion: "detenida",
  };
}

export async function actualizarCapasCuenta(ref: EntityRef): Promise<{ ok: boolean; capas: CapaPuntero[]; error?: string }> {
  try {
    const uid = ref.id;
    const userRef = { kind: "user", id: uid };

    const localDoc = readLibrarySnapshot(userRef);
    const cloudDoc = await listLibrary(userRef);

    const capas: CapaPuntero[] = [...localDoc.items]
      .filter((it): it is CapaPuntero => it.type === "file" && it.tags?.includes("capa"))
      .map((it) => ({
        id: it.id,
        nombre: it.title || it.id,
        categoria: it.tags?.includes("categoria") ? (it.tags.find((t) => t !== "capa") ?? "produccion") ?? "produccion" : "produccion",
        etapa: it.tags?.includes("etapa") ? it.tags.find((t) => t !== "capa" && t !== "categoria") ?? "" : "",
        archivo: it.url ?? it.note ?? it.id,
        origen: "ambos",
        estado: "en-linea",
        tamanio: undefined,
        maggaboxLink: undefined,
        driveLink: undefined,
      }));

    const seedIndex = capas.findIndex((c) => c.id === SEED.id);
    if (seedIndex === -1) {
      capas.unshift({ ...SEED });
    }

    return { ok: true, capas };
  } catch (e) {
    return { ok: false, capas: [], error: (e as Error).message };
  }
}

export function obtenerEstadoCapa(capa: CapaPuntero): CapaEstado {
  if (capa.origen === "ambos") return "en-linea";
  if (capa.origen === "magentabox") return "sin-nodo";
  if (capa.origen === "drive") return "sin-drive";
  return "difiere";
}

export function obtenerBadges(capa: CapaPuntero): string[] {
  const badges: string[] = [];
  if (capa.origen.includes("magentabox")) badges.push("Maggabox");
  if (capa.origen.includes("drive")) badges.push("Drive");
  if (capa.origen === "ambos") badges.push("ambos");
  if (capa.estado === "difiere") badges.push("difiere");
  if (capa.estado === "sin-nodo" || capa.estado === "sin-drive") badges.push("fuera-de-línea");
  return badges;
}

export function tieneContenido(capa: CapaPuntero): boolean {
  if (capa.estado !== "en-linea") return false;
  return !!(capa.maggaboxLink || capa.driveLink);
}