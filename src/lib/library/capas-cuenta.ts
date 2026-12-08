// src/lib/library/capas-cuenta.ts
// Capas de mi cuenta (BIB1201B · architecture/biblioteca-capas-cuenta-1201.md §2-3)
//
// Registro por cuenta en entity_state(user:<uid>, 'library-capas') SOLO con
// PUNTEROS: id, nombre, nodo, ruta relativa, carpeta raíz de Drive y canal.
// Nada de contenido privado viaja a Supabase. El árbol y los archivos se leen
// en vivo del manifiesto.json de la capa por el transporte de neurona/A1 que
// ya existe (src/lib/storage/backends.ts + neurona-driver.ts) y, sin nodo, de
// Drive con el token del usuario (carpetas-remotas.ts). Las reglas de fusión,
// insignias y árbol son puras; los cargadores de red viven al final y solo
// usan esos transportes, nunca inventan otro.

export type NodoCapa = "maggabox" | "a1" | "neurona";

/** Puntero de una capa de la cuenta. Nunca lleva contenido privado. */
export interface CapaCuenta {
  id: string;
  nombre: string;
  nodo: NodoCapa;
  /** Ruta relativa de la capa dentro del nodo. */
  ruta: string;
  /** Ruta relativa del manifiesto dentro del nodo. */
  rutaManifiesto: string;
  driveFolderId: string | null;
  canal: string | null;
  estado: "activa" | "propuesta" | "pausada";
  actualizado: string | null;
}

export const CLAVE_REGISTRO_CAPAS = "library-capas";

/** Semilla de la cuenta: Producción StarSeed (maggabox + Drive). */
export const SEMILLA_PRODUCCION_STARSEED: CapaCuenta = {
  id: "produccion-starseed",
  nombre: "Producción StarSeed",
  nodo: "maggabox",
  ruta: "capas_privadas/maggasukha/produccion-starseed",
  rutaManifiesto: "capas_privadas/maggasukha/produccion-starseed/manifiesto.json",
  driveFolderId: "1VdO_wGAMjJM4bGoIRIF_WovlZyYMuwqY",
  canal: "Producción audiovisual · diseño",
  estado: "activa",
  actualizado: null,
};

export const ORIGENES = ["maggabox", "drive", "ambos", "conflicto", "ausente"] as const;
export type OrigenEntrada = (typeof ORIGENES)[number];

export const TIPOS_ENTRADA = ["archivo", "carpeta", "pesado_indice"] as const;
export type TipoEntrada = (typeof TIPOS_ENTRADA)[number];

/** Una entrada del manifiesto.json versionado que escribe BIB1201C. */
export interface EntradaManifiesto {
  nombre: string;
  ruta_relativa: string;
  drive_id: string | null;
  sha256: string;
  size_bytes: number;
  mtime: string;
  origen: OrigenEntrada;
  tipo: TipoEntrada;
  variacion?: number;
  ausente_desde?: string | null;
}

export interface ManifiestoCapa {
  version: 1;
  capa_id: string;
  capa_nombre: string;
  actualizado: string;
  entradas: EntradaManifiesto[];
}

/** Insignia por archivo: de dónde está de verdad y si difiere o falta. */
export type Insignia = "maggabox" | "drive" | "ambos" | "difiere" | "fuera-de-linea";

export const ETIQUETA_INSIGNIA: Record<Insignia, string> = {
  maggabox: "Maggabox",
  drive: "Drive",
  ambos: "En ambos",
  difiere: "Difiere",
  "fuera-de-linea": "Fuera de línea",
};

export interface ArchivoCapa {
  nombre: string;
  ruta: string;
  origen: OrigenEntrada;
  insignia: Insignia;
  driveId: string | null;
  sha256: string;
  sizeBytes: number;
  mtime: string;
  tipo: TipoEntrada;
  ausenteDesde: string | null;
}

export type NivelArbol = "categoria" | "proyecto" | "etapa" | "archivo";

export interface NodoArbolCapa {
  nombre: string;
  ruta: string;
  tipo: NivelArbol;
  insignia?: Insignia;
  archivo?: ArchivoCapa;
  hijos: NodoArbolCapa[];
}

/** Valida el manifiesto.json de una capa (BIB1201C). Solo estructura, sin I/O. */
export function validarManifiesto(data: unknown): data is ManifiestoCapa {
  return typeof data === "object" && data !== null && (data as any).version === 1;
}
