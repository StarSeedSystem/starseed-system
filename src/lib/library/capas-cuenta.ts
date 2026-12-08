// src/lib/library/capas-cuenta.ts
// BIB1201B · «Capas de mi cuenta». Registro por cuenta en entity_state(user:<uid>, 'library-capas')
// con SOLO punteros (nada de contenido privado en Supabase) y fusión de manifiestos para la vista.
// El árbol se lee en vivo del nodo (Maggabox) por el transporte de neurona/relevo que ya existe o,
// sin nodo, de Drive con el token del usuario (carpetas-remotas.ts). Aquí va la lógica pura.

import { getEntityState, setEntityState, type EntityRef } from "@/lib/sync/entity-state";

export const LIBRARY_CAPAS_KEY = "library-capas";
export const VERSION_REGISTRO_CAPAS = 1;

export type OrigenCapa = "maggabox" | "drive";
export type EstadoArchivo = OrigenCapa | "ambos" | "difiere" | "fuera-de-linea";

export const ETIQUETA_ESTADO: Record<EstadoArchivo, string> = {
  maggabox: "Maggabox",
  drive: "Drive",
  ambos: "En ambos",
  difiere: "Difiere",
  "fuera-de-linea": "Fuera de línea",
};

export interface PunteroCapa {
  id: string;
  nombre: string;
  nodo: string;
  ruta: string;
  driveId: string;
  canal: string;
}

export interface RegistroCapas {
  version: number;
  capas: PunteroCapa[];
  actualizado?: string;
}

export interface ArchivoCapa {
  ruta: string;
  nombre: string;
  sha256?: string;
  bytes?: number;
  mtime?: string;
  driveId?: string;
  enlace?: string;
  origen?: OrigenCapa;
  estado?: EstadoArchivo;
}

export interface EtapaCapa { nombre: string; archivos: ArchivoCapa[]; }
export interface ProyectoCapa { nombre: string; etapas: EtapaCapa[]; }
export interface CategoriaCapa { nombre: string; proyectos: ProyectoCapa[]; }

export interface ManifiestoCapa {
  version: number;
  capa: string;
  actualizado?: string;
  categorias: CategoriaCapa[];
}

export const CAPA_PRODUCCION_STARSEED: PunteroCapa = {
  id: "produccion-starseed",
  nombre: "Producción StarSeed",
  nodo: "maggabox",
  ruta: "capas_privadas/maggasukha/produccion-starseed",
  driveId: "1VdO_wGAMjJM4bGoIRIF_WovlZyYMuwqY",
  canal: "Producción audiovisual · diseño",
};

/** Registro mínimo con la semilla de Producción StarSeed. */
export function semillaRegistroCapas(): RegistroCapas {
  return { version: VERSION_REGISTRO_CAPAS, capas: [{ ...CAPA_PRODUCCION_STARSEED }] };
}

function texto(v: unknown, def = ""): string {
  return typeof v === "string" ? v : def;
}

function normalizarPuntero(raw: unknown): PunteroCapa | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== "string" || !r.id || typeof r.nombre !== "string" || !r.nombre) return null;
  return {
    id: r.id,
    nombre: r.nombre,
    nodo: texto(r.nodo, CAPA_PRODUCCION_STARSEED.nodo),
    ruta: texto(r.ruta),
    driveId: texto(r.driveId),
    canal: texto(r.canal),
  };
}

/** Normaliza el doc leído de entity_state y garantiza la semilla, sin duplicar ids. */
export function normalizarRegistroCapas(raw: unknown): RegistroCapas {
  const r = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const vistos = new Set<string>();
  const capas: PunteroCapa[] = [];
  const lista = Array.isArray(r.capas) ? r.capas : [];
  for (const item of lista) {
    const p = normalizarPuntero(item);
    if (p && !vistos.has(p.id)) { vistos.add(p.id); capas.push(p); }
  }
  if (!vistos.has(CAPA_PRODUCCION_STARSEED.id)) capas.unshift({ ...CAPA_PRODUCCION_STARSEED });
  const version = typeof r.version === "number" ? r.version : VERSION_REGISTRO_CAPAS;
  const actualizado = typeof r.actualizado === "string" ? r.actualizado : undefined;
  return { version, capas, ...(actualizado ? { actualizado } : {}) };
}

function esObjeto(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === "object";
}

function esArchivo(v: unknown): v is ArchivoCapa {
  return esObjeto(v) && typeof v.ruta === "string" && v.ruta.length > 0 && typeof v.nombre === "string";
}

function esEtapa(v: unknown): v is EtapaCapa {
  return esObjeto(v) && typeof v.nombre === "string" && Array.isArray(v.archivos) && v.archivos.every(esArchivo);
}

function esProyecto(v: unknown): v is ProyectoCapa {
  return esObjeto(v) && typeof v.nombre === "string" && Array.isArray(v.etapas) && v.etapas.every(esEtapa);
}

function esCategoria(v: unknown): v is CategoriaCapa {
  return esObjeto(v) && typeof v.nombre === "string" && Array.isArray(v.proyectos) && v.proyectos.every(esProyecto);
}

/** Valida la estructura de un manifiesto: categorías → proyectos → etapas → archivos. */
export function validarManifiesto(data: unknown): data is ManifiestoCapa {
  return esObjeto(data) && typeof data.version === "number" && typeof data.capa === "string"
    && Array.isArray(data.categorias) && data.categorias.every(esCategoria);
}

function fusionarArchivo(a: ArchivoCapa, b: ArchivoCapa): ArchivoCapa {
  const ambosSha = !!a.sha256 && !!b.sha256;
  return {
    ...a,
    sha256: a.sha256 ?? b.sha256,
    bytes: a.bytes ?? b.bytes,
    mtime: a.mtime ?? b.mtime,
    driveId: a.driveId ?? b.driveId,
    enlace: a.enlace ?? b.enlace,
    estado: ambosSha ? (a.sha256 === b.sha256 ? "ambos" : "difiere") : "ambos",
  };
}

function fusionarArchivos(a: ArchivoCapa[], b: ArchivoCapa[]): ArchivoCapa[] {
  const mapa = new Map<string, ArchivoCapa>();
  for (const x of a) mapa.set(x.ruta, { ...x, origen: x.origen ?? "maggabox", estado: x.origen ?? "maggabox" });
  for (const y of b) {
    const x = mapa.get(y.ruta);
    mapa.set(y.ruta, x
      ? fusionarArchivo(x, { ...y, origen: y.origen ?? "drive" })
      : { ...y, origen: y.origen ?? "drive", estado: y.origen ?? "drive" });
  }
  return [...mapa.values()];
}

function fusionarPorNombre<T extends { nombre: string }>(a: T[], b: T[], juntar: (x: T, y: T) => T): T[] {
  const mapa = new Map(a.map((x) => [x.nombre, x]));
  for (const y of b) {
    const x = mapa.get(y.nombre);
    mapa.set(y.nombre, x ? juntar(x, y) : y);
  }
  return [...mapa.values()];
}

function marcarOrigen(m: ManifiestoCapa, lado: OrigenCapa): ManifiestoCapa {
  const marcar = (a: ArchivoCapa): ArchivoCapa => ({
    ...a,
    origen: a.origen ?? lado,
    estado: a.estado ?? a.origen ?? lado,
  });
  return {
    ...m,
    categorias: m.categorias.map((c) => ({
      nombre: c.nombre,
      proyectos: c.proyectos.map((p) => ({
        nombre: p.nombre,
        etapas: p.etapas.map((e) => ({ nombre: e.nombre, archivos: e.archivos.map(marcar) })),
      })),
    })),
  };
}

function masReciente(a?: string, b?: string): string | undefined {
  if (!a) return b;
  if (!b) return a;
  return a >= b ? a : b;
}

/**
 * Fusiona el manifiesto de la Maggabox y el de Drive en un solo árbol. Cada archivo recibe su
 * insignia: «maggabox» o «drive» si solo está en un lado, «ambos» si coinciden y «difiere» si el
 * sha256 no cuadra. Solo un lado disponible ⇒ ese lado. Ninguno ⇒ null (la vista lo dice, no finge).
 */
export function fusionarManifiesto(
  maggabox: ManifiestoCapa | null,
  drive: ManifiestoCapa | null,
): ManifiestoCapa | null {
  if (!maggabox && !drive) return null;
  if (!maggabox) return marcarOrigen(drive as ManifiestoCapa, "drive");
  if (!drive) return marcarOrigen(maggabox, "maggabox");
  const categorias = fusionarPorNombre(maggabox.categorias, drive.categorias, (ca, cb) => ({
    nombre: ca.nombre,
    proyectos: fusionarPorNombre(ca.proyectos, cb.proyectos, (pa, pb) => ({
      nombre: pa.nombre,
      etapas: fusionarPorNombre(pa.etapas, pb.etapas, (ea, eb) => ({
        nombre: ea.nombre,
        archivos: fusionarArchivos(ea.archivos, eb.archivos),
      })),
    })),
  }));
  return { ...maggabox, actualizado: masReciente(maggabox.actualizado, drive.actualizado), categorias };
}

/** Avisos honestos de qué fuente falta; nunca una lista vacía sin explicación. */
export function avisosDeFuentes(nodoEnLinea: boolean, driveDisponible: boolean): string[] {
  const avisos: string[] = [];
  if (!nodoEnLinea) avisos.push("La Maggabox no está en línea: se muestra lo que hay en Drive.");
  if (!driveDisponible) avisos.push("La sesión de Drive no está disponible: se muestra lo que hay en la Maggabox.");
  if (!nodoEnLinea && !driveDisponible) avisos.push("No se puede leer la capa ahora mismo: fuera de línea y sin sesión de Drive.");
  return avisos;
}

function refCuenta(userId: string): EntityRef {
  return { kind: "user", id: userId };
}

/** Lee el registro de capas de la cuenta (solo punteros). Nunca lanza: sin fila, devuelve la semilla. */
export async function leerRegistroCapas(userId: string): Promise<RegistroCapas> {
  try {
    const row = await getEntityState<RegistroCapas>(refCuenta(userId), LIBRARY_CAPAS_KEY);
    return normalizarRegistroCapas(row?.value);
  } catch {
    return semillaRegistroCapas();
  }
}

/** Guarda el registro de capas de la cuenta. Best-effort: un fallo de red no rompe la vista. */
export async function guardarRegistroCapas(userId: string, registro: RegistroCapas): Promise<void> {
  try {
    await setEntityState(refCuenta(userId), LIBRARY_CAPAS_KEY, normalizarRegistroCapas(registro));
  } catch {
    /* la UI mantiene el registro local */
  }
}
