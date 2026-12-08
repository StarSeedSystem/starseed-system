<<<<<<< HEAD
// Registro por cuenta de las capas de la Biblioteca (BIB1201B).
// SOLO punteros: id, nombre, nodo, ruta relativa, id de la carpeta raíz de Drive
// y canal de MetaGenesis. El contenido privado NUNCA va a Supabase.
// Este módulo es PURO (sin red, sin disco, sin Supabase) para poder probarse de
// punta a punta: el panel inyecta la persistencia y el transporte.

import {
  CATEGORIAS,
  ETAPAS,
  ETIQUETAS_ETAPA,
  IDENTIDAD_CATEGORIA,
  type CategoriaProduccion,
  type EtapaProduccion,
} from "@/lib/capas-personales/tipos";

/** Clave de `entity_state(user:<uid>, …)` donde vive el registro de capas. */
export const CLAVE_ESTADO_CAPAS = "library-capas" as const;

export type EstadoCapa = "activa" | "propuesta" | "pausada";

/** Puntero de una capa de la cuenta; nunca incluye contenido. */
export interface CapaCuenta {
  id: string;
  nombre: string;
  nodo: string;
  ruta: string;
  driveIdRaiz?: string;
  canal?: string;
  estado?: EstadoCapa;
}

export type OrigenArchivo = "maggabox" | "drive" | "ambos" | "conflicto" | "ausente";

/** Entrada del `manifiesto.json` que publica BIB1201C en la raíz de la capa. */
export interface EntradaManifiesto {
  nombre: string;
  ruta_relativa: string;
  drive_id?: string | null;
  sha256?: string;
  size_bytes?: number;
  mtime?: string;
  origen?: string;
  tipo?: string;
  variacion?: number;
  ausente_desde?: string | null;
}

export interface ManifiestoCapa {
  version?: number;
  capa_id?: string;
  capa_nombre?: string;
  actualizado?: string;
  entradas?: EntradaManifiesto[];
}

export type InsigniaArchivo = "maggabox" | "drive" | "ambos" | "difiere" | "fuera-de-linea";

export const ETIQUETA_INSIGNIA: Record<InsigniaArchivo, string> = {
  maggabox: "Maggabox",
  drive: "Drive",
  ambos: "En ambos",
  difiere: "Difiere",
  "fuera-de-linea": "Fuera de línea",
};

export interface ArchivoCapa {
  nombre: string;
  ruta: string;
  insignia: InsigniaArchivo;
  driveId?: string;
  enlace?: string;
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
  categorias: CategoriaCapa[];
  totalArchivos: number;
  actualizado: string | null;
}

/** Semilla fija: «Producción StarSeed» existe en toda cuenta desde el primer día. */
export const SEMILLA_CAPAS: CapaCuenta[] = [
  {
    id: "produccion-starseed",
    nombre: "Producción StarSeed",
    nodo: "maggabox",
    ruta: "capas_privadas/maggasukha/produccion-starseed",
    driveIdRaiz: "1VdO_wGAMjJM4bGoIRIF_WovlZyYMuwqY",
    canal: "Producción audiovisual · diseño",
    estado: "activa",
  },
];

function texto(valor: unknown): string | undefined {
  return typeof valor === "string" && valor.trim() !== "" ? valor : undefined;
}

/** Convierte un puntero crudo en `CapaCuenta`; null si le falta identidad o ruta. */
export function normalizarCapa(valor: unknown): CapaCuenta | null {
  if (!valor || typeof valor !== "object") return null;
  const o = valor as Record<string, unknown>;
  const id = texto(o.id);
  const nombre = texto(o.nombre);
  const ruta = texto(o.ruta);
  if (!id || !nombre || !ruta) return null;
  const estado =
    o.estado === "activa" || o.estado === "propuesta" || o.estado === "pausada"
      ? (o.estado as EstadoCapa)
      : undefined;
  return {
    id,
    nombre,
    ruta,
    nodo: texto(o.nodo) ?? "maggabox",
    driveIdRaiz: texto(o.driveIdRaiz),
    canal: texto(o.canal),
    estado,
  };
}

/** Normaliza una lista de punteros descartando duplicados y entradas inválidas. */
export function normalizarCapas(valor: unknown): CapaCuenta[] {
  if (!Array.isArray(valor)) return [];
  const salida: CapaCuenta[] = [];
  const vistos = new Set<string>();
  for (const item of valor) {
    const capa = normalizarCapa(item);
    if (capa && !vistos.has(capa.id)) {
      vistos.add(capa.id);
      salida.push(capa);
    }
  }
  return salida;
}

/** Une lo registrado y lo publicado por BIB1201C; la semilla rellena lo que falte. */
export function fusionarCapas(
  registradas: CapaCuenta[],
  publicadas: CapaCuenta[] = [],
): CapaCuenta[] {
  const salida: CapaCuenta[] = [];
  const vistos = new Set<string>();
  for (const capa of [...registradas, ...publicadas, ...SEMILLA_CAPAS]) {
    if (vistos.has(capa.id)) continue;
    vistos.add(capa.id);
    salida.push(capa);
  }
  return salida;
}

/** Insignia honesta por archivo según su origen en el manifiesto. */
export function insigniaDe(origen: unknown): InsigniaArchivo {
  switch (origen) {
    case "maggabox":
      return "maggabox";
    case "drive":
      return "drive";
    case "ambos":
      return "ambos";
    case "conflicto":
      return "difiere";
    default:
      return "fuera-de-linea";
  }
}

function esEntrada(valor: unknown): valor is EntradaManifiesto {
  if (!valor || typeof valor !== "object") return false;
  const o = valor as Record<string, unknown>;
  return typeof o.nombre === "string" && typeof o.ruta_relativa === "string";
}

/** Parsea el `manifiesto.json` tolerando datos viejos o incompletos. */
export function parsearManifiesto(entrada: string | unknown): ManifiestoCapa | null {
  let obj: unknown = entrada;
  if (typeof entrada === "string") {
    try {
      obj = JSON.parse(entrada);
    } catch {
      return null;
    }
  }
  if (!obj || typeof obj !== "object") return null;
  const o = obj as Record<string, unknown>;
  const entradas = Array.isArray(o.entradas) ? o.entradas.filter(esEntrada) : [];
  return {
    version: typeof o.version === "number" ? o.version : undefined,
    capa_id: texto(o.capa_id),
    capa_nombre: texto(o.capa_nombre),
    actualizado: texto(o.actualizado),
    entradas,
  };
}

function embellecer(id: string): string {
  const limpio = id.replace(/[-_]+/g, " ").trim();
  return limpio ? limpio.charAt(0).toUpperCase() + limpio.slice(1) : "Sin nombre";
}

function etiquetaCategoria(id: string): string {
  return (CATEGORIAS as string[]).includes(id)
    ? IDENTIDAD_CATEGORIA[id as CategoriaProduccion].etiqueta
    : embellecer(id);
}

function etiquetaEtapa(id: string): string {
  return (ETAPAS as string[]).includes(id)
    ? ETIQUETAS_ETAPA[id as EtapaProduccion]
    : embellecer(id);
}

function enlaceDe(entrada: EntradaManifiesto): string | undefined {
  return entrada.drive_id
    ? `https://drive.google.com/file/d/${entrada.drive_id}/view`
    : undefined;
}

function ordenCategoria(a: CategoriaCapa, b: CategoriaCapa): number {
  const ia = (CATEGORIAS as string[]).indexOf(a.id);
  const ib = (CATEGORIAS as string[]).indexOf(b.id);
  if (ia !== -1 && ib !== -1) return ia - ib;
  if (ia !== -1) return -1;
  if (ib !== -1) return 1;
  return a.nombre.localeCompare(b.nombre);
}

function ordenEtapa(a: EtapaCapa, b: EtapaCapa): number {
  const ia = (ETAPAS as string[]).indexOf(a.id);
  const ib = (ETAPAS as string[]).indexOf(b.id);
  if (ia !== -1 && ib !== -1) return ia - ib;
  if (ia !== -1) return -1;
  if (ib !== -1) return 1;
  return a.nombre.localeCompare(b.nombre);
}

function obtenerCategoria(mapa: Map<string, CategoriaCapa>, id: string): CategoriaCapa {
  let cat = mapa.get(id);
  if (!cat) {
    cat = { id, nombre: etiquetaCategoria(id), proyectos: [] };
    mapa.set(id, cat);
  }
  return cat;
}

function obtenerProyecto(cat: CategoriaCapa, id: string): ProyectoCapa {
  let proy = cat.proyectos.find((p) => p.id === id);
  if (!proy) {
    proy = { id, nombre: embellecer(id), etapas: [] };
    cat.proyectos.push(proy);
  }
  return proy;
}

function obtenerEtapa(proy: ProyectoCapa, id: string): EtapaCapa {
  let etapa = proy.etapas.find((e) => e.id === id);
  if (!etapa) {
    etapa = { id, nombre: etiquetaEtapa(id), archivos: [] };
    proy.etapas.push(etapa);
  }
  return etapa;
}

/** Construye categorías → proyectos → etapas → archivos desde el manifiesto. */
export function construirArbol(manifiesto: ManifiestoCapa | null): ArbolCapa {
  const mapa = new Map<string, CategoriaCapa>();
  let totalArchivos = 0;
  for (const entrada of manifiesto?.entradas ?? []) {
    if (entrada.tipo === "carpeta") continue;
    const partes = entrada.ruta_relativa.split("/").filter(Boolean);
    const catId = partes[0] ?? "otros";
    const proyId = partes[1] ?? "general";
    const etapaId = partes[2] ?? "sin-etapa";
    const nombre = partes.length > 0 ? partes[partes.length - 1] : entrada.nombre;
    const etapa = obtenerEtapa(obtenerProyecto(obtenerCategoria(mapa, catId), proyId), etapaId);
    etapa.archivos.push({
      nombre,
      ruta: entrada.ruta_relativa,
      insignia: insigniaDe(entrada.origen),
      driveId: entrada.drive_id ?? undefined,
      enlace: enlaceDe(entrada),
    });
    totalArchivos += 1;
  }

  const categorias = [...mapa.values()].sort(ordenCategoria);
  for (const cat of categorias) {
    cat.proyectos.sort((a, b) => a.nombre.localeCompare(b.nombre));
    for (const proy of cat.proyectos) {
      proy.etapas.sort(ordenEtapa);
      for (const etapa of proy.etapas) etapa.archivos.sort((a, b) => a.nombre.localeCompare(b.nombre));
    }
  }
  return { categorias, totalArchivos, actualizado: manifiesto?.actualizado ?? null };
}

export interface EstadoVistaCapas {
  nodoEnLinea: boolean;
  driveConectado: boolean;
  capas: number;
  totalArchivos: number;
}

/** Mensaje honesto: nunca finge una lista vacía cuando falta nodo o sesión. */
export function mensajeEstado(estado: EstadoVistaCapas): string {
  if (estado.capas === 0) return "Tu cuenta todavía no tiene capas registradas.";
  if (!estado.nodoEnLinea && !estado.driveConectado) {
    return "El nodo Maggabox está fuera de línea y la sesión de Drive no está disponible. Vuelve a conectar tu cuenta para ver los archivos.";
  }
  if (!estado.nodoEnLinea) {
    return "El nodo Maggabox está fuera de línea; se muestran los archivos disponibles en Drive.";
  }
  if (!estado.driveConectado) {
    return "La sesión de Drive no está disponible; se muestran los archivos disponibles en el nodo Maggabox.";
  }
  if (estado.totalArchivos === 0) {
    return "Las capas están conectadas pero su manifiesto todavía no tiene archivos.";
  }
  return "";
=======
// src/lib/library/capas-cuenta.ts
// Lógica para gestionar las capas de la cuenta del usuario en la biblioteca
// BIB1201Bb-d1 · Producción StarSeed

export interface CapaCuenta {
  id: string;
  nombre: string;
  manifiestoUrl: string; // URL al JSON con la estructura (categorías/proyectos/etapas/archivos)
  tipo: "maggabox" | "drive" | "ambas" | "difiere";
  ultimaSinc: string; // ISO
}

/** Obtiene las capas registradas para el usuario actual. */
export async function fetchCapasCuenta(userId: string): Promise<CapaCuenta[]> {
  // Punteros a entidad_state(user:<uid>,'library-capas')
  // Simulado por ahora hasta cableado real
  return [];
}

/** Valida la estructura de un manifiesto de capa. */
export function validarManifiesto(data: any): boolean {
  if (!data || typeof data !== "object") return false;
  return Array.isArray(data.categorias);
>>>>>>> a116a4af7 (salvavidas · BIB1201Bc: trabajo del agente antes de las puertas (tsc / vitest))
}
