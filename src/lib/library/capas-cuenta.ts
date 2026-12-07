// «Capas de mi cuenta» (BIB1201B) — registro y árbol puro.
//
// En `entity_state(user:<uid>, 'library-capas')` SOLO viajan punteros: id,
// nombre, nodo, ruta relativa y carpeta raíz de Drive. Ni un archivo, ni una
// ruta privada del dueño, ni contenido: el árbol se lee en vivo del nodo por
// el transporte de neurona existente o de Drive con el token del usuario.
import { getEntityStateChecked, setEntityStateChecked, type EntityRef } from "@/lib/sync/entity-state";

export const CLAVE_CAPAS = "library-capas";
export const VERSION_REGISTRO = 1;

/** Presencia de un archivo entre la Maggabox y Drive. */
export type Presencia = "maggabox" | "drive" | "ambos" | "difiere" | "fuera-linea";

/** Puntero de una capa de la cuenta. Nunca lleva contenido. */
export type CapaCuenta = {
  id: string;
  nombre: string;
  nodo: string;
  /** Ruta relativa dentro del nodo (p. ej. capas_privadas/maggasukha/…). */
  ruta: string;
  driveId?: string;
  canal?: string;
};

export type RegistroCapas = {
  version: number;
  capas: CapaCuenta[];
  actualizado: string | null;
};

export type ArchivoCapa = {
  nombre: string;
  ruta: string;
  tamano?: number;
  sha256?: string;
  driveId?: string;
  enlace?: string;
  presencia?: Presencia;
};

export type EtapaCapa = { nombre: string; archivos: ArchivoCapa[] };
export type ProyectoCapa = { nombre: string; etapas: EtapaCapa[] };
export type CategoriaCapa = { nombre: string; proyectos: ProyectoCapa[] };

export type ManifiestoCapa = {
  version: number;
  actualizado: string | null;
  categorias: CategoriaCapa[];
};

/** Lo que la vista necesita de una capa ya leída (nodo y/o Drive). */
export type ResultadoCapa = {
  manifiesto: ManifiestoCapa;
  nodoEnLinea: boolean;
  driveConectado: boolean;
  avisos: string[];
};

/** Semilla acordada: Producción StarSeed, puntero puro. */
export const SEMILLA_PRODUCCION: CapaCuenta = {
  id: "produccion-starseed",
  nombre: "Producción StarSeed",
  nodo: "maggabox",
  ruta: "capas_privadas/maggasukha/produccion-starseed",
  driveId: "1VdO_wGAMjJM4bGoIRIF_WovlZyYMuwqY",
  canal: "Producción audiovisual · diseño",
};

export function registroPorDefecto(): RegistroCapas {
  return { version: VERSION_REGISTRO, capas: [{ ...SEMILLA_PRODUCCION }], actualizado: null };
}

export function manifiestoVacio(): ManifiestoCapa {
  return { version: VERSION_REGISTRO, actualizado: null, categorias: [] };
}

function texto(valor: unknown): string {
  return typeof valor === "string" ? valor.trim() : "";
}

/** Acepta `{ capas: [...] }` o un array; deduplica por id y garantiza la semilla. */
export function normalizarRegistro(valor: unknown): RegistroCapas {
  const crudas = Array.isArray(valor)
    ? valor
    : valor && typeof valor === "object" && Array.isArray((valor as { capas?: unknown }).capas)
      ? (valor as { capas: unknown[] }).capas
      : [];
  const vistas = new Set<string>();
  const capas: CapaCuenta[] = [];
  for (const cruda of crudas) {
    if (!cruda || typeof cruda !== "object") continue;
    const fila = cruda as Record<string, unknown>;
    const id = texto(fila.id);
    const nombre = texto(fila.nombre);
    if (!id || !nombre || vistas.has(id)) continue;
    vistas.add(id);
    capas.push({
      id,
      nombre,
      nodo: texto(fila.nodo) || "maggabox",
      ruta: texto(fila.ruta),
      ...(texto(fila.driveId) ? { driveId: texto(fila.driveId) } : {}),
      ...(texto(fila.canal) ? { canal: texto(fila.canal) } : {}),
    });
  }
  if (!vistas.has(SEMILLA_PRODUCCION.id)) capas.unshift({ ...SEMILLA_PRODUCCION });
  const actualizado = valor && typeof valor === "object" ? texto((valor as { actualizado?: unknown }).actualizado) : "";
  return { version: VERSION_REGISTRO, capas, actualizado: actualizado || null };
}

function nombreDe(valor: unknown, claves: string[]): string {
  if (!valor || typeof valor !== "object") return "";
  const fila = valor as Record<string, unknown>;
  for (const clave of claves) {
    const n = texto(fila[clave]);
    if (n) return n;
  }
  return "";
}

function listaDe(valor: unknown, claves: string[]): unknown[] {
  if (Array.isArray(valor)) return valor;
  if (valor && typeof valor === "object") {
    const fila = valor as Record<string, unknown>;
    for (const clave of claves) {
      if (Array.isArray(fila[clave])) return fila[clave] as unknown[];
    }
  }
  return [];
}

function archivoDe(valor: unknown, ruta: string): ArchivoCapa | null {
  if (!valor || typeof valor !== "object") return null;
  const fila = valor as Record<string, unknown>;
  const rutaFinal = texto(fila.ruta) || ruta;
  const nombre = texto(fila.nombre) || texto(fila.name) || rutaFinal.split("/").filter(Boolean).pop() || "";
  if (!nombre) return null;
  const tamano = typeof fila.tamano === "number" ? fila.tamano : typeof fila.tam === "number" ? fila.tam : undefined;
  const sha256 = texto(fila.sha256) || texto(fila.hash);
  const driveId = texto(fila.driveId) || texto(fila.id);
  const enlace = texto(fila.enlace) || texto(fila.url) || texto(fila.webViewLink);
  return {
    nombre,
    ruta: rutaFinal,
    ...(tamano !== undefined ? { tamano } : {}),
    ...(sha256 ? { sha256 } : {}),
    ...(driveId ? { driveId } : {}),
    ...(enlace ? { enlace } : {}),
  };
}

/** Devuelve un nombre de categoría/proyecto/etapa legible y no vacío. */
function nombreRama(valor: unknown, claves: string[], defecto: string): string {
  return nombreDe(valor, claves) || defecto;
}

function ordenar<T extends { nombre: string }>(lista: T[]): T[] {
  return [...lista].sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
}

/**
 * Normaliza un `manifiesto.json` tolerante. Acepta el árbol anidado
 * (categorías → proyectos → etapas → archivos) o una lista plana de archivos
 * con `ruta` del tipo `categoría/proyecto/etapa/archivo.ext`.
 */
export function normalizarManifiesto(valor: unknown): ManifiestoCapa {
  if (!valor || typeof valor !== "object") return manifiestoVacio();
  const fila = valor as Record<string, unknown>;
  const actualizado = texto(fila.actualizado) || null;
  const categoriasCrudas = listaDe(fila, ["categorias", "categorías", "arbol", "árbol"]);
  const categorias: CategoriaCapa[] = [];
  for (const cruda of categoriasCrudas) {
    if (!cruda || typeof cruda !== "object") continue;
    const proyectos: ProyectoCapa[] = [];
    for (const proyectoCrudo of listaDe(cruda, ["proyectos", "proyecto", "items"])) {
      const etapas: EtapaCapa[] = [];
      for (const etapaCruda of listaDe(proyectoCrudo, ["etapas", "etapa", "stages"])) {
        const archivos = listaDe(etapaCruda, ["archivos", "files", "items"])
          .map((a, i) => archivoDe(a, String(i)))
          .filter((a): a is ArchivoCapa => a !== null);
        if (archivos.length) etapas.push({ nombre: nombreRama(etapaCruda, ["nombre", "name"], "Sin etapa"), archivos });
      }
      if (etapas.length) proyectos.push({ nombre: nombreRama(proyectoCrudo, ["nombre", "name"], "Sin proyecto"), etapas });
    }
    if (proyectos.length) categorias.push({ nombre: nombreRama(cruda, ["nombre", "name"], "Sin categoría"), proyectos });
  }

  // Lista plana: cada ruta fija categoría, proyecto y etapa.
  const planos = listaDe(fila, ["archivos", "files"]);
  for (const crudo of planos) {
    const archivo = archivoDe(crudo, "");
    if (!archivo) continue;
    const partes = archivo.ruta.split("/").filter(Boolean);
    if (partes.length < 2) continue;
    const [categoria, proyecto, etapa = "Sin etapa"] = partes;
    insertarArchivo(categorias, categoria, proyecto, etapa, archivo);
  }

  for (const categoria of categorias) {
    categoria.proyectos = ordenar(categoria.proyectos).map((p) => ({ ...p, etapas: ordenar(p.etapas) }));
  }
  return { version: VERSION_REGISTRO, actualizado, categorias: ordenar(categorias) };
}

function insertarArchivo(categorias: CategoriaCapa[], categoria: string, proyecto: string, etapa: string, archivo: ArchivoCapa): void {
  let c = categorias.find((x) => x.nombre === categoria);
  if (!c) { c = { nombre: categoria, proyectos: [] }; categorias.push(c); }
  let p = c.proyectos.find((x) => x.nombre === proyecto);
  if (!p) { p = { nombre: proyecto, etapas: [] }; c.proyectos.push(p); }
  let e = p.etapas.find((x) => x.nombre === etapa);
  if (!e) { e = { nombre: etapa, archivos: [] }; p.etapas.push(e); }
  if (!e.archivos.some((a) => a.ruta === archivo.ruta && a.nombre === archivo.nombre)) e.archivos.push(archivo);
}

function presenciaDe(nodo: ArchivoCapa | undefined, drive: ArchivoCapa | undefined): Presencia {
  if (nodo && drive) {
    if (nodo.sha256 && drive.sha256 && nodo.sha256 !== drive.sha256) return "difiere";
    return "ambos";
  }
  return nodo ? "maggabox" : "drive";
}

/**
 * Fusiona el manifiesto del nodo y el de Drive por ruta. Si el sha256 difiere,
 * el archivo se marca «difiere» (dos variaciones, nunca se pisa).
 */
type ParArchivos = { nodo?: ArchivoCapa; drive?: ArchivoCapa };

export function fusionarManifiestos(nodo: ManifiestoCapa | null, drive: ManifiestoCapa | null): ManifiestoCapa {
  const indice = new Map<string, Map<string, Map<string, Map<string, ParArchivos>>>>();
  const anotar = (m: ManifiestoCapa | null, lado: "nodo" | "drive") => {
    for (const c of m?.categorias ?? []) for (const p of c.proyectos) for (const e of p.etapas) {
      for (const a of e.archivos) {
        const nivelC = indice.get(c.nombre) ?? indice.set(c.nombre, new Map()).get(c.nombre)!;
        const nivelP = nivelC.get(p.nombre) ?? nivelC.set(p.nombre, new Map()).get(p.nombre)!;
        const nivelE = nivelP.get(e.nombre) ?? nivelP.set(e.nombre, new Map()).get(e.nombre)!;
        const clave = a.ruta || a.nombre;
        const par = nivelE.get(clave) ?? {};
        if (lado === "nodo") par.nodo = a;
        else par.drive = a;
        nivelE.set(clave, par);
      }
    }
  };
  anotar(nodo, "nodo");
  anotar(drive, "drive");
  const categorias: CategoriaCapa[] = [];
  for (const [nombreC, proyectos] of indice) {
    const listaProyectos: ProyectoCapa[] = [];
    for (const [nombreP, etapas] of proyectos) {
      const listaEtapas: EtapaCapa[] = [];
      for (const [nombreE, archivos] of etapas) {
        const listaArchivos: ArchivoCapa[] = [];
        for (const [clave, par] of archivos) {
          const base = par.nodo ?? par.drive;
          if (!base) continue;
          const enlace = par.drive?.enlace ?? par.nodo?.enlace;
          listaArchivos.push({ ...base, ruta: clave, presencia: presenciaDe(par.nodo, par.drive), ...(enlace ? { enlace } : {}) });
        }
        if (listaArchivos.length) listaEtapas.push({ nombre: nombreE, archivos: ordenar(listaArchivos) });
      }
      if (listaEtapas.length) listaProyectos.push({ nombre: nombreP, etapas: ordenar(listaEtapas) });
    }
    if (listaProyectos.length) categorias.push({ nombre: nombreC, proyectos: ordenar(listaProyectos) });
  }
  return {
    version: VERSION_REGISTRO,
    actualizado: nodo?.actualizado ?? drive?.actualizado ?? null,
    categorias: ordenar(categorias),
  };
}

export function contarArchivos(m: ManifiestoCapa): number {
  return m.categorias.reduce((total, c) => total + c.proyectos.reduce((t, p) => t + p.etapas.reduce((x, e) => x + e.archivos.length, 0), 0), 0);
}

/** Avisos honestos: nunca se finge una lista vacía cuando falta un medio. */
export function avisosDeEstado(estado: { nodoEnLinea: boolean; driveConectado: boolean }): string[] {
  const avisos: string[] = [];
  if (!estado.nodoEnLinea) avisos.push("El nodo Maggabox está fuera de línea: el árbol se lee de Drive si está conectado.");
  if (!estado.driveConectado) avisos.push("La sesión de Google Drive no está conectada o caducó.");
  if (!estado.nodoEnLinea && !estado.driveConectado) avisos.push("Sin Maggabox ni Drive ahora mismo: no hay forma de leer esta capa.");
  return avisos;
}

/** Lee el registro de la cuenta; sin sesión o sin fila devuelve la semilla. */
export async function leerRegistroCapas(ref: EntityRef | null): Promise<{ registro: RegistroCapas; error: string | null }> {
  if (!ref) return { registro: registroPorDefecto(), error: null };
  const { row, error } = await getEntityStateChecked<unknown>(ref, CLAVE_CAPAS);
  return { registro: row ? normalizarRegistro(row.value) : registroPorDefecto(), error };
}

/** Guarda SOLO punteros normalizados en `entity_state(user, 'library-capas')`. */
export async function guardarRegistroCapas(ref: EntityRef, registro: RegistroCapas): Promise<{ ok: boolean; error: string | null }> {
  const { error } = await setEntityStateChecked(ref, CLAVE_CAPAS, normalizarRegistro(registro));
  return { ok: !error, error };
}
