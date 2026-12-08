// src/lib/library/capas-cuenta.ts
// Capas de la cuenta en la Biblioteca — registro por cuenta en entity_state
// SOLO punteros (nada de contenido privado en Supabase)

"use client";

import { getEntityState, setEntityState, type EntityRef } from "@/lib/sync/entity-state";
import { listarCarpetasRemotas, type ResultadoCarpetas, type CarpetaRemota } from "@/lib/storage/carpetas-remotas";

export const CAPAS_CUENTA_KEY = "library-capas";

export interface CapaCuentaPointer {
  id: string;
  nombre: string;
  nodo: "maggabox" | "drive" | "otro";
  rutaRelativa: string;
  driveRootId?: string;
  canal?: string;
  manifiestoVersion?: number;
  ultimaSinc: string;
}

export interface CapaCuenta extends CapaCuentaPointer {
  tipo: "maggabox" | "drive" | "ambas" | "difiere";
}

export interface ManifiestoCapa {
  version: number;
  categorias: CategoriaManifiesto[];
  actualizado: string;
}

export interface CategoriaManifiesto {
  id: string;
  nombre: string;
  proyectos: ProyectoManifiesto[];
}

export interface ProyectoManifiesto {
  id: string;
  nombre: string;
  etapas: EtapaManifiesto[];
}

export interface EtapaManifiesto {
  id: string;
  nombre: string;
  archivos: ArchivoManifiesto[];
}

export interface ArchivoManifiesto {
  id: string;
  nombre: string;
  tipo: string;
  tamaño: number;
  mtime: string;
  sha256?: string;
  origen: "maggabox" | "drive" | "ambos";
  driveId?: string;
  maggaboxPath?: string;
  enlaceDrive?: string;
  enlaceMaggabox?: string;
}

export type InsigniaArchivo = "maggabox" | "drive" | "ambas" | "difiere" | "fuera-linea";

export interface ArchivoConInsignia extends ArchivoManifiesto {
  insignia: InsigniaArchivo;
}

export interface ArchivoConRuta extends ArchivoConInsignia {
  _categoria: string;
  _proyecto: string;
  _etapa: string;
}

function userRef(uid: string): EntityRef {
  return { kind: "user", id: uid };
}

const SEMILLA_PRODUCCION_STARSEED: CapaCuentaPointer = {
  id: "produccion-starseed",
  nombre: "Producción StarSeed",
  nodo: "maggabox",
  rutaRelativa: "capas_privadas/maggasukha/produccion-starseed",
  driveRootId: "1VdO_wGAMjJM4bGoIRIF_WovlZyYMuwqY",
  canal: "Producción audiovisual · diseño",
  manifiestoVersion: 0,
  ultimaSinc: new Date().toISOString(),
};

export function getSemillaProduccionStarSeed(): CapaCuentaPointer {
  return { ...SEMILLA_PRODUCCION_STARSEED };
}

export async function fetchCapasCuenta(uid: string): Promise<CapaCuenta[]> {
  try {
    const row = await getEntityState<{ capas: CapaCuentaPointer[] }>(userRef(uid), CAPAS_CUENTA_KEY);
    if (!row?.value?.capas?.length) {
      await ensureSemilla(uid);
      return [toCapaCuenta(SEMILLA_PRODUCCION_STARSEED)];
    }
    return row.value.capas.map(toCapaCuenta);
  } catch {
    return [toCapaCuenta(SEMILLA_PRODUCCION_STARSEED)];
  }
}

async function ensureSemilla(uid: string): Promise<void> {
  try {
    await setEntityState(userRef(uid), CAPAS_CUENTA_KEY, { capas: [SEMILLA_PRODUCCION_STARSEED] });
  } catch {
    // best-effort
  }
}

export function toCapaCuenta(p: CapaCuentaPointer): CapaCuenta {
  const tipo: CapaCuenta["tipo"] = p.nodo === "maggabox" && p.driveRootId ? "ambas" : p.nodo === "drive" ? "drive" : "maggabox";
  return { ...p, tipo };
}

export function validarManifiesto(data: unknown): data is ManifiestoCapa {
  if (!data || typeof data !== "object") return false;
  const d = data as Record<string, unknown>;
  return typeof d.version === "number" && Array.isArray(d.categorias) && typeof d.actualizado === "string";
}

export function validarCategoria(data: unknown): data is CategoriaManifiesto {
  if (!data || typeof data !== "object") return false;
  const d = data as Record<string, unknown>;
  return typeof d.id === "string" && typeof d.nombre === "string" && Array.isArray(d.proyectos);
}

export function validarProyecto(data: unknown): data is ProyectoManifiesto {
  if (!data || typeof data !== "object") return false;
  const d = data as Record<string, unknown>;
  return typeof d.id === "string" && typeof d.nombre === "string" && Array.isArray(d.etapas);
}

export function validarEtapa(data: unknown): data is EtapaManifiesto {
  if (!data || typeof data !== "object") return false;
  const d = data as Record<string, unknown>;
  return typeof d.id === "string" && typeof d.nombre === "string" && Array.isArray(d.archivos);
}

export function validarArchivo(data: unknown): data is ArchivoManifiesto {
  if (!data || typeof data !== "object") return false;
  const d = data as Record<string, unknown>;
  return (
    typeof d.id === "string" &&
    typeof d.nombre === "string" &&
    typeof d.tipo === "string" &&
    typeof d.tamaño === "number" &&
    typeof d.mtime === "string" &&
    (d.origen === "maggabox" || d.origen === "drive" || d.origen === "ambos")
  );
}

export function fusionarManifiestos(base: ManifiestoCapa, entrante: ManifiestoCapa): ManifiestoCapa {
  const mapaBase = new Map(base.categorias.map((c) => [c.id, c]));
  for (const catEnt of entrante.categorias) {
    const catBase = mapaBase.get(catEnt.id);
    if (!catBase) {
      mapaBase.set(catEnt.id, { ...catEnt });
      continue;
    }
    const mapaProyBase = new Map(catBase.proyectos.map((p) => [p.id, p]));
    for (const proyEnt of catEnt.proyectos) {
      const proyBase = mapaProyBase.get(proyEnt.id);
      if (!proyBase) {
        mapaProyBase.set(proyEnt.id, { ...proyEnt });
        continue;
      }
      const mapaEtapaBase = new Map(proyBase.etapas.map((e) => [e.id, e]));
      for (const etapaEnt of proyEnt.etapas) {
        const etapaBase = mapaEtapaBase.get(etapaEnt.id);
        if (!etapaBase) {
          mapaEtapaBase.set(etapaEnt.id, { ...etapaEnt });
          continue;
        }
        const mapaArchBase = new Map(etapaBase.archivos.map((a) => [a.id, a]));
        for (const archEnt of etapaEnt.archivos) {
          const archBase = mapaArchBase.get(archEnt.id);
          if (!archBase) {
            mapaArchBase.set(archEnt.id, { ...archEnt });
            continue;
          }
          if (archEnt.mtime > archBase.mtime) {
            mapaArchBase.set(archEnt.id, { ...archEnt });
          } else if (archEnt.mtime === archBase.mtime && archEnt.sha256 && archEnt.sha256 !== archBase.sha256) {
            mapaArchBase.set(archEnt.id, { ...archEnt, origen: "ambos" });
          }
        }
        mapaEtapaBase.set(etapaEnt.id, { ...etapaEnt, archivos: Array.from(mapaArchBase.values()) });
      }
      mapaProyBase.set(proyEnt.id, { ...proyEnt, etapas: Array.from(mapaEtapaBase.values()) });
    }
    mapaBase.set(catEnt.id, { ...catEnt, proyectos: Array.from(mapaProyBase.values()) });
  }
  return {
    version: Math.max(base.version, entrante.version) + 1,
    categorias: Array.from(mapaBase.values()),
    actualizado: new Date().toISOString(),
  };
}

export function calcularInsignia(archivo: ArchivoManifiesto, maggaboxDisponible: boolean, driveDisponible: boolean): InsigniaArchivo {
  if (!maggaboxDisponible && !driveDisponible) return "fuera-linea";
  if (archivo.origen === "ambos") {
    if (maggaboxDisponible && driveDisponible) return "ambas";
    if (maggaboxDisponible) return "maggabox";
    if (driveDisponible) return "drive";
    return "fuera-linea";
  }
  if (archivo.origen === "maggabox") return maggaboxDisponible ? "maggabox" : "fuera-linea";
  if (archivo.origen === "drive") return driveDisponible ? "drive" : "fuera-linea";
  return "fuera-linea";
}

export function archivoConInsignia(archivo: ArchivoManifiesto, maggaboxDisponible: boolean, driveDisponible: boolean): ArchivoConInsignia {
  return { ...archivo, insignia: calcularInsignia(archivo, maggaboxDisponible, driveDisponible) };
}

export async function leerManifiestoDesdeNeurona(rutaRelativa: string): Promise<ManifiestoCapa | null> {
  try {
    const baseUrl = process.env.NEXT_PUBLIC_NEURONA_BASE_URL || "http://localhost:4500";
    const response = await fetch(`${baseUrl}/capas/${rutaRelativa}/manifiesto.json`, {
      next: { revalidate: 60 },
    });
    if (!response.ok) return null;
    const data = await response.json();
    return validarManifiesto(data) ? data : null;
  } catch {
    return null;
  }
}

export async function leerManifiestoDesdeDrive(driveRootId: string, accessToken: string): Promise<ManifiestoCapa | null> {
  try {
    const url = `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(`name='manifiesto.json' and '${driveRootId}' in parents and trashed=false`)}&fields=files(id)&pageSize=1`;
    const r = await fetch(url, { headers: { Authorization: `Bearer ${accessToken}` } });
    if (!r.ok) return null;
    const j = (await r.json()) as { files?: { id: string }[] };
    const fileId = j.files?.[0]?.id;
    if (!fileId) return null;
    const contentUrl = `https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`;
    const cr = await fetch(contentUrl, { headers: { Authorization: `Bearer ${accessToken}` } });
    if (!cr.ok) return null;
    const data = await cr.json();
    return validarManifiesto(data) ? data : null;
  } catch {
    return null;
  }
}

export async function obtenerManifiestoCapa(
  capa: CapaCuenta,
  accessToken?: string
): Promise<{ manifiesto: ManifiestoCapa | null; fuente: "neurona" | "drive" | "none"; maggaboxOk: boolean; driveOk: boolean }> {
  let manifiesto: ManifiestoCapa | null = null;
  let fuente: "neurona" | "drive" | "none" = "none";
  let maggaboxOk = false;
  let driveOk = false;

  if (capa.nodo === "maggabox" || capa.nodo === "otro") {
    manifiesto = await leerManifiestoDesdeNeurona(capa.rutaRelativa);
    maggaboxOk = !!manifiesto;
    fuente = manifiesto ? "neurona" : "none";
  }

  if (!manifiesto && capa.driveRootId && accessToken) {
    manifiesto = await leerManifiestoDesdeDrive(capa.driveRootId, accessToken);
    driveOk = !!manifiesto;
    if (manifiesto) fuente = "drive";
  } else if (capa.driveRootId) {
    driveOk = false;
  }

  return { manifiesto, fuente, maggaboxOk, driveOk };
}

export function aplanarArbol(manifiesto: ManifiestoCapa, maggaboxOk: boolean, driveOk: boolean): ArchivoConRuta[] {
  const resultado: ArchivoConRuta[] = [];
  for (const cat of manifiesto.categorias) {
    for (const proy of cat.proyectos) {
      for (const etapa of proy.etapas) {
        for (const arch of etapa.archivos) {
          resultado.push({
            ...archivoConInsignia(arch, maggaboxOk, driveOk),
            _categoria: cat.nombre,
            _proyecto: proy.nombre,
            _etapa: etapa.nombre,
          });
        }
      }
    }
  }
  return resultado;
}

export function agruparPorCategoria(
  archivos: ArchivoConRuta[]
): Map<string, Map<string, Map<string, ArchivoConRuta[]>>> {
  const mapa = new Map<string, Map<string, Map<string, ArchivoConRuta[]>>>();
  for (const arch of archivos) {
    const cat = arch._categoria || "Sin categoría";
    const proy = arch._proyecto || "Sin proyecto";
    const etapa = arch._etapa || "Sin etapa";
    if (!mapa.has(cat)) mapa.set(cat, new Map());
    const mProy = mapa.get(cat)!;
    if (!mProy.has(proy)) mProy.set(proy, new Map());
    const mEtapa = mProy.get(proy)!;
    if (!mEtapa.has(etapa)) mEtapa.set(etapa, []);
    mEtapa.get(etapa)!.push(arch);
  }
  return mapa;
}
