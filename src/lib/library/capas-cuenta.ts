"use client";

import { currentUserRef, getEntityStateChecked, setEntityStateChecked, subscribeEntityState, type EntityRef } from "@/lib/sync/entity-state";
import type { CategoriaProduccion, EtapaProduccion, EstadoProduccion, FaseProduccion } from "@/lib/library/store";
import type { ResultadoCarpetas } from "@/lib/storage/carpetas-remotas";

export type TipoCapa = "maggabox" | "drive" | "ambas" | "difiere" | "fuera-de-linea";

export interface CapaCuenta {
  id: string;
  nombre: string;
  nodo: "maggabox" | "drive" | "otro";
  rutaRelativa: string;
  driveRootId?: string;
  canal?: string;
  manifiestoVersion?: number;
  manifiestoUrl?: string;
  ultimaSinc: string;
  estado: "activa" | "propuesta" | "archivada";
}

export interface ArchivoCapa {
  id: string;
  nombre: string;
  ruta: string;
  tipo: "archivo" | "carpeta";
  tamaño?: number;
  modificado?: string;
  sha256?: string;
  origen: "maggabox" | "drive" | "ambas" | "difiere";
  enlaceDrive?: string;
  enlaceMaggabox?: string;
  hijos?: ArchivoCapa[];
}

export interface ManifiestoCapa {
  version: number;
  actualizado: string;
  categorias: CategoriaManifiesto[];
}

export interface CategoriaManifiesto {
  id: CategoriaProduccion;
  nombre: string;
  proyectos: ProyectoManifiesto[];
}

export interface ProyectoManifiesto {
  id: string;
  nombre: string;
  categoria: CategoriaProduccion;
  etapas: EtapaManifiesto[];
  estado: EstadoProduccion;
  fase: FaseProduccion;
  hay: boolean;
  falta: string[];
  driveLink?: string;
  maggaboxLink?: string;
  ficha?: string;
  guion?: string;
  indice?: string;
}

export interface EtapaManifiesto {
  id: EtapaProduccion;
  nombre: string;
  archivos: ArchivoManifiesto[];
}

export interface ArchivoManifiesto {
  id: string;
  nombre: string;
  ruta: string;
  tamaño: number;
  modificado: string;
  sha256: string;
  origen: "maggabox" | "drive" | "ambas" | "difiere";
  enlaceDrive?: string;
  enlaceMaggabox?: string;
}

export interface CapaConArbol {
  capa: CapaCuenta;
  arbol: CategoriaManifiesto[] | null;
  error: string | null;
  cargando: boolean;
  origenDatos: "neurona" | "drive" | "cache" | null;
}

export const CAPA_SEMILLA_PRODUCCION: Omit<CapaCuenta, "id" | "ultimaSinc"> = {
  nombre: "Producción StarSeed",
  nodo: "maggabox",
  rutaRelativa: "capas_privadas/maggasukha/produccion-starseed",
  driveRootId: "1VdO_wGAMjJM4bGoIRIF_WovlZyYMuwqY",
  canal: "Producción audiovisual · diseño",
  manifiestoVersion: 1,
  estado: "activa",
};

const KEY_CAPAS = "library-capas";

export async function obtenerCapasCuenta(): Promise<CapaCuenta[]> {
  const ref = await currentUserRef();
  if (!ref) return [];

  const resultado = await getEntityStateChecked<CapaCuenta[]>(ref, KEY_CAPAS);
  if (resultado.error) return [];
  return resultado.row?.value ?? [];
}

export async function guardarCapasCuenta(capas: CapaCuenta[]): Promise<{ ok: boolean; error: string | null }> {
  const ref = await currentUserRef();
  if (!ref) return { ok: false, error: "Sin sesión" };

  const resultado = await setEntityStateChecked(ref, KEY_CAPAS, capas);
  return { ok: !resultado.error, error: resultado.error };
}

export async function asegurarCapaSemilla(): Promise<CapaCuenta[]> {
  const capas = await obtenerCapasCuenta();
  const existe = capas.some((c) => c.nombre === "Producción StarSeed");
  if (existe) return capas;

  const nueva: CapaCuenta = {
    ...CAPA_SEMILLA_PRODUCCION,
    id: `capa-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    ultimaSinc: new Date().toISOString(),
  };

  const actualizadas = [...capas, nueva];
  await guardarCapasCuenta(actualizadas);
  return actualizadas;
}

export function validarManifiesto(data: unknown): data is ManifiestoCapa {
  if (!data || typeof data !== "object") return false;
  const obj = data as Record<string, unknown>;
  return (
    typeof obj.version === "number" &&
    typeof obj.actualizado === "string" &&
    Array.isArray(obj.categorias)
  );
}

export function normalizarManifiesto(data: unknown): ManifiestoCapa | null {
  if (!validarManifiesto(data)) return null;
  return data;
}

export function fusionarManifiestos(neurona: ManifiestoCapa | null, drive: ManifiestoCapa | null): ManifiestoCapa | null {
  if (!neurona && !drive) return null;
  if (!neurona) return drive;
  if (!drive) return neurona;

  const categoriasMap = new Map<string, CategoriaManifiesto>();

  for (const cat of neurona.categorias) {
    categoriasMap.set(cat.id, { ...cat, proyectos: [...cat.proyectos] });
  }

  for (const catDrive of drive.categorias) {
    const existente = categoriasMap.get(catDrive.id);
    if (!existente) {
      categoriasMap.set(catDrive.id, { ...catDrive, proyectos: [...catDrive.proyectos] });
      continue;
    }

    const proyectosMap = new Map<string, ProyectoManifiesto>();
    for (const p of existente.proyectos) proyectosMap.set(p.id, { ...p, etapas: p.etapas.map((e) => ({ ...e, archivos: [...e.archivos] })) });

    for (const pDrive of catDrive.proyectos) {
      const pExistente = proyectosMap.get(pDrive.id);
      if (!pExistente) {
        proyectosMap.set(pDrive.id, { ...pDrive, etapas: pDrive.etapas.map((e) => ({ ...e, archivos: [...e.archivos] })) });
        continue;
      }

      const etapasMap = new Map<string, EtapaManifiesto>();
      for (const e of pExistente.etapas) etapasMap.set(e.id, { ...e, archivos: [...e.archivos] });

      for (const eDrive of pDrive.etapas) {
        const eExistente = etapasMap.get(eDrive.id);
        if (!eExistente) {
          etapasMap.set(eDrive.id, { ...eDrive, archivos: [...eDrive.archivos] });
          continue;
        }

        const archivosMap = new Map<string, ArchivoManifiesto>();
        for (const a of eExistente.archivos) archivosMap.set(a.id, { ...a });

        for (const aDrive of eDrive.archivos) {
          const aExistente = archivosMap.get(aDrive.id);
          if (!aExistente) {
            archivosMap.set(aDrive.id, { ...aDrive, origen: "drive" });
            continue;
          }

          const mismoContenido = aExistente.sha256 === aDrive.sha256 && aExistente.tamaño === aDrive.tamaño;
          archivosMap.set(aDrive.id, {
            ...aExistente,
            origen: mismoContenido ? "ambas" : "difiere",
            enlaceDrive: aDrive.enlaceDrive ?? aExistente.enlaceDrive,
            enlaceMaggabox: aExistente.enlaceMaggabox ?? aDrive.enlaceMaggabox,
          });
        }

        etapasMap.set(eDrive.id, {
          ...eExistente,
          archivos: Array.from(archivosMap.values()),
        });
      }

      proyectosMap.set(pDrive.id, {
        ...pExistente,
        estado: pDrive.estado !== "en-espera" ? pDrive.estado : pExistente.estado,
        fase: Math.max(pDrive.fase, pExistente.fase),
        hay: pExistente.hay || pDrive.hay,
        falta: [...new Set([...pExistente.falta, ...pDrive.falta])],
        etapas: Array.from(etapasMap.values()),
      });
    }

    categoriasMap.set(catDrive.id, {
      ...existente,
      proyectos: Array.from(proyectosMap.values()),
    });
  }

  return {
    version: Math.max(neurona.version, drive.version),
    actualizado: new Date().toISOString(),
    categorias: Array.from(categoriasMap.values()),
  };
}

export function calcularBadgeArchivo(archivo: ArchivoManifiesto): TipoCapa {
  return archivo.origen;
}

export function obtenerEstadoCapa(capa: CapaCuenta, arbol: CategoriaManifiesto[] | null, error: string | null): {
  tieneDatos: boolean;
  mensaje: string | null;
  icono: string;
} {
  if (error) {
    if (error.includes("neurona") || error.includes("tiempo")) {
      return { tieneDatos: false, mensaje: "Neurona fuera de línea. Se muestra lo disponible en Drive.", icono: "wifi-off" };
    }
    if (error.includes("Drive") || error.includes("sesión")) {
      return { tieneDatos: false, mensaje: "Sesión de Drive caducada. Vuelve a conectar para ver archivos de Drive.", icono: "hard-drive" };
    }
    return { tieneDatos: false, mensaje: error, icono: "alert-triangle" };
  }
  if (!arbol || arbol.length === 0) {
    return { tieneDatos: false, mensaje: "La capa no tiene contenido visible.", icono: "folder-open" };
  }
  return { tieneDatos: true, mensaje: null, icono: "check-circle" };
}

export function suscribirCapasCuenta(callback: (capas: CapaCuenta[]) => void): () => void {
  let ref: EntityRef | null = null;
  let unsub: (() => void) | null = null;

  currentUserRef().then((r) => {
    ref = r;
    if (ref) {
      unsub = subscribeEntityState(ref, KEY_CAPAS, (change) => {
        if (!change.self && change.value) {
          callback(change.value as CapaCuenta[]);
        }
      });
    }
  });

  return () => {
    unsub?.();
  };
}

export async function leerManifiestoDesdeNeurona(urlBase: string): Promise<ManifiestoCapa | null> {
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 5000);
    const response = await fetch(`${urlBase}/manifiesto.json`, {
      headers: { Accept: "application/json" },
      signal: controller.signal,
    });
    clearTimeout(timeoutId);
    if (!response.ok) return null;
    const data = await response.json();
    return normalizarManifiesto(data);
  } catch {
    return null;
  }
}

export async function leerManifiestoDesdeDrive(
  driveRootId: string,
  token: string
): Promise<ManifiestoCapa | null> {
  try {
    const url = `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(`name='manifiesto.json' and '${driveRootId}' in parents and trashed=false`)}&fields=files(id,name)`;
    const response = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
    if (!response.ok) return null;
    const data = await response.json();
    if (!data.files?.length) return null;

    const fileId = data.files[0].id;
    const fileUrl = `https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`;
    const fileResponse = await fetch(fileUrl, { headers: { Authorization: `Bearer ${token}` } });
    if (!fileResponse.ok) return null;
    const manifiesto = await fileResponse.json();
    return normalizarManifiesto(manifiesto);
  } catch {
    return null;
  }
}

export function construirArbolArchivos(manifiesto: ManifiestoCapa): CategoriaManifiesto[] {
  return manifiesto.categorias.map((cat) => ({
    ...cat,
    proyectos: cat.proyectos.map((p) => ({
      ...p,
      etapas: p.etapas.map((e) => ({
        ...e,
        archivos: e.archivos.map((a) => ({
          ...a,
          origen: calcularBadgeArchivo(a),
        })),
      })),
    })),
  }));
}
