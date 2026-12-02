"use client";

import { getEntityState, setEntityState, subscribeEntityState, type EntityRef } from "@/lib/sync/entity-state";

export type NodoCapa = "maggabox" | "drive" | "local";

export interface CapaCuenta {
  id: string;
  nombre: string;
  nodo: NodoCapa;
  rutaRelativa: string;
  driveRootFolderId?: string;
  canalMetagenesis?: string;
  versionManifiesto: number;
  actualizadaEn: string;
}

export interface CapasCuentaDoc {
  capas: CapaCuenta[];
  version: number;
  actualizadaEn: string;
}

const CAPAS_KEY = "library-capas";
const DOC_VERSION = 1 as const;

export function defaultCapasCuentaDoc(): CapasCuentaDoc {
  return { capas: [], version: DOC_VERSION, actualizadaEn: new Date().toISOString() };
}

function normalizeDoc(raw: unknown): CapasCuentaDoc {
  if (!raw || typeof raw !== "object") return defaultCapasCuentaDoc();
  const r = raw as Record<string, unknown>;
  const capas = Array.isArray(r.capas)
    ? r.capas
        .filter((c): c is CapaCuenta => {
          if (!c || typeof c !== "object") return false;
          const id = (c as Record<string, unknown>).id;
          return typeof id === "string" && id.length > 0;
        })
        .map((c) => ({
          id: String((c as Record<string, unknown>).id),
          nombre: String((c as Record<string, unknown>).nombre ?? "Sin nombre"),
          nodo: (["maggabox", "drive", "local"] as NodoCapa[]).includes((c as Record<string, unknown>).nodo as NodoCapa)
            ? ((c as Record<string, unknown>).nodo as NodoCapa)
            : "local",
          rutaRelativa: String((c as Record<string, unknown>).rutaRelativa ?? ""),
          driveRootFolderId: typeof (c as Record<string, unknown>).driveRootFolderId === "string"
            ? (c as Record<string, unknown>).driveRootFolderId
            : undefined,
          canalMetagenesis: typeof (c as Record<string, unknown>).canalMetagenesis === "string"
            ? (c as Record<string, unknown>).canalMetagenesis
            : undefined,
          versionManifiesto: typeof (c as Record<string, unknown>).versionManifiesto === "number"
            ? (c as Record<string, unknown>).versionManifiesto
            : 0,
          actualizadaEn: typeof (c as Record<string, unknown>).actualizadaEn === "string"
            ? (c as Record<string, unknown>).actualizadaEn
            : new Date().toISOString(),
        }))
    : [];
  return { capas, version: DOC_VERSION, actualizadaEn: new Date().toISOString() };
}

function userRef(uid: string): EntityRef {
  return { kind: "user", id: uid };
}

export async function getCapasCuenta(uid: string): Promise<CapasCuentaDoc> {
  try {
    const row = await getEntityState<CapasCuentaDoc>(userRef(uid), CAPAS_KEY);
    if (!row || !row.value) return defaultCapasCuentaDoc();
    return normalizeDoc(row.value);
  } catch {
    return defaultCapasCuentaDoc();
  }
}

export async function setCapasCuenta(uid: string, doc: CapasCuentaDoc): Promise<void> {
  try {
    await setEntityState(userRef(uid), CAPAS_KEY, doc);
  } catch {
    /* best-effort: la UI ya aplicó el cambio de forma optimista */
  }
}

export function subscribeCapasCuenta(uid: string, cb: (doc: CapasCuentaDoc) => void): () => void {
  try {
    return subscribeEntityState<CapasCuentaDoc>(userRef(uid), CAPAS_KEY, (change) => {
      if (change.self) return;
      cb(normalizeDoc(change.value));
    });
  } catch {
    return () => {};
  }
}

export function semillaProduccionStarseed(uid: string): CapaCuenta {
  return {
    id: `capa-produccion-starseed-${uid}`,
    nombre: "Producción StarSeed",
    nodo: "maggabox",
    rutaRelativa: "capas_privadas/maggasukha/produccion-starseed",
    driveRootFolderId: "1VdO_wGAMjJM4bGoIRIF_WovlZyYMuwqY",
    canalMetagenesis: "Producción audiovisual · diseño",
    versionManifiesto: 0,
    actualizadaEn: new Date().toISOString(),
  };
}

export async function asegurarSemillaProduccion(uid: string): Promise<CapasCuentaDoc> {
  const doc = await getCapasCuenta(uid);
  const existe = doc.capas.some((c) => c.id === `capa-produccion-starseed-${uid}`);
  if (existe) return doc;
  const semilla = semillaProduccionStarseed(uid);
  const next: CapasCuentaDoc = {
    capas: [semilla, ...doc.capas],
    version: DOC_VERSION,
    actualizadaEn: new Date().toISOString(),
  };
  await setCapasCuenta(uid, next);
  return next;
}

export type InsigniaArchivo =
  | "maggabox"
  | "drive"
  | "ambos"
  | "difiere"
  | "fuera-de-linea";

export interface ArchivoManifiesto {
  id: string;
  nombre: string;
  tipo: "archivo" | "carpeta";
  ruta: string;
  sha256?: string;
  tamaño?: number;
  mtime?: string;
  origen?: "maggabox" | "drive" | "ambos";
  enlaceDrive?: string;
  etapa?: string;
  proyecto?: string;
  categoria?: string;
}

export interface ManifiestoCapa {
  version: number;
  actualizadoEn: string;
  categorias: CategoriaManifiesto[];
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

export interface ArbolCapa {
  categorias: NodoArbol[];
}

export interface NodoArbol {
  id: string;
  nombre: string;
  tipo: "categoria" | "proyecto" | "etapa" | "archivo";
  hijos?: NodoArbol[];
  insignia?: InsigniaArchivo;
  archivo?: ArchivoManifiesto;
  proyectoId?: string;
  etapaId?: string;
  categoriaId?: string;
}

export function normalizarDoc(raw: unknown): CapasCuentaDoc {
  return normalizeDoc(raw);
}

export function calcularInsigniaArchivo(archivo: ArchivoManifiesto): InsigniaArchivo {
  return calcularInsignia(archivo);
}

export function manifiestoAArbol(manifiesto: ManifiestoCapa): ArbolCapa {
  const categorias: NodoArbol[] = manifiesto.categorias.map((cat) => ({
    id: cat.id,
    nombre: cat.nombre,
    tipo: "categoria" as const,
    categoriaId: cat.id,
    hijos: cat.proyectos.map((proj) => ({
      id: proj.id,
      nombre: proj.nombre,
      tipo: "proyecto" as const,
      proyectoId: proj.id,
      categoriaId: cat.id,
      hijos: proj.etapas.map((etapa) => ({
        id: etapa.id,
        nombre: etapa.nombre,
        tipo: "etapa" as const,
        etapaId: etapa.id,
        proyectoId: proj.id,
        categoriaId: cat.id,
        hijos: etapa.archivos.map((archivo) => ({
          id: archivo.id,
          nombre: archivo.nombre,
          tipo: "archivo" as const,
          archivo,
          insignia: calcularInsignia(archivo),
          proyectoId: proj.id,
          etapaId: etapa.id,
          categoriaId: cat.id,
        })),
      })),
    })),
  }));
  return { categorias };
}

function calcularInsignia(archivo: ArchivoManifiesto): InsigniaArchivo {
  if (!archivo.origen) return "fuera-de-linea";
  if (archivo.origen === "ambos") {
    return archivo.sha256 && archivo.enlaceDrive ? "ambos" : "difiere";
  }
  return archivo.origen;
}

export interface EstadoCapa {
  capa: CapaCuenta;
  arbol: ArbolCapa | null;
  cargando: boolean;
  error?: "nodo-fuera-de-linea" | "drive-sesion-caducada" | "manifiesto-no-encontrado" | "error";
  detalleError?: string;
}

export async function leerManifiestoDesdeNodo(
  nodo: NodoCapa,
  rutaRelativa: string,
  driveRootFolderId?: string
): Promise<{ ok: true; manifiesto: ManifiestoCapa } | { ok: false; error: EstadoCapa["error"]; detalle?: string }> {
  if (nodo === "maggabox") {
    return { ok: false, error: "nodo-fuera-de-linea", detalle: "El nodo Maggabox no está accesible desde el navegador. Usa la app nativa o la malla de neuronas." };
  }
  if (nodo === "drive") {
    return { ok: false, error: "drive-sesion-caducada", detalle: "La sesión de Google Drive ha caducado. Reconecta en Integraciones." };
  }
  return { ok: false, error: "error", detalle: `Nodo ${nodo} no soportado.` };
}

export function fusionarManifiestos(
  maggabox: ManifiestoCapa | null,
  drive: ManifiestoCapa | null
): ManifiestoCapa {
  if (!maggabox && !drive) return { version: 0, actualizadoEn: new Date().toISOString(), categorias: [] };
  if (!maggabox) return { ...drive!, version: drive!.version, actualizadoEn: new Date().toISOString() };
  if (!drive) return { ...maggabox, version: maggabox.version, actualizadoEn: new Date().toISOString() };

  const mergedCategorias = fusionarCategorias(maggabox.categorias, drive.categorias);
  return {
    version: Math.max(maggabox.version, drive.version),
    actualizadoEn: new Date().toISOString(),
    categorias: mergedCategorias,
  };
}

function fusionarCategorias(a: CategoriaManifiesto[], b: CategoriaManifiesto[]): CategoriaManifiesto[] {
  const mapa = new Map<string, CategoriaManifiesto>();
  for (const cat of [...a, ...b]) {
    const existing = mapa.get(cat.id);
    if (!existing) {
      mapa.set(cat.id, { ...cat, proyectos: [...cat.proyectos] });
    } else {
      existing.proyectos = fusionarProyectos(existing.proyectos, cat.proyectos);
    }
  }
  return Array.from(mapa.values());
}

function fusionarProyectos(a: ProyectoManifiesto[], b: ProyectoManifiesto[]): ProyectoManifiesto[] {
  const mapa = new Map<string, ProyectoManifiesto>();
  for (const proj of [...a, ...b]) {
    const existing = mapa.get(proj.id);
    if (!existing) {
      mapa.set(proj.id, { ...proj, etapas: [...proj.etapas] });
    } else {
      existing.etapas = fusionarEtapas(existing.etapas, proj.etapas);
    }
  }
  return Array.from(mapa.values());
}

function fusionarEtapas(a: EtapaManifiesto[], b: EtapaManifiesto[]): EtapaManifiesto[] {
  const mapa = new Map<string, EtapaManifiesto>();
  for (const etapa of [...a, ...b]) {
    const existing = mapa.get(etapa.id);
    if (!existing) {
      mapa.set(etapa.id, { ...etapa, archivos: [...etapa.archivos] });
    } else {
      existing.archivos = fusionarArchivos(existing.archivos, etapa.archivos);
    }
  }
  return Array.from(mapa.values());
}

function fusionarArchivos(a: ArchivoManifiesto[], b: ArchivoManifiesto[]): ArchivoManifiesto[] {
  const mapa = new Map<string, ArchivoManifiesto>();
  for (const archivo of [...a, ...b]) {
    const existing = mapa.get(archivo.id);
    if (!existing) {
      mapa.set(archivo.id, { ...archivo });
    } else {
      const origenes = new Set<string>();
      if (existing.origen) origenes.add(existing.origen);
      if (archivo.origen) origenes.add(archivo.origen);
      mapa.set(archivo.id, {
        ...existing,
        ...archivo,
        origen: origenes.size === 2 ? "ambos" : (origenes.values().next().value ?? undefined),
        sha256: archivo.sha256 ?? existing.sha256,
        enlaceDrive: archivo.enlaceDrive ?? existing.enlaceDrive,
      });
    }
  }
  return Array.from(mapa.values());
}