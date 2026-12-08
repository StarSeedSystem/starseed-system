// Capas de la cuenta · BIB1201B
// ─────────────────────────────────────────────────────────────────────────────
// Registro por cuenta en entity_state(user:<uid>,'library-capas') con SOLO
// punteros: id, nombre, nodo, ruta relativa, carpeta de Drive y canal. El árbol
// y los archivos se leen en vivo del manifiesto.json de la capa (nodo) o de
// Drive; nunca se guarda contenido privado aquí ni en Supabase.

import type { EntityRef } from "@/lib/sync/entity-state";
import { getEntityStateChecked, setEntityStateChecked } from "@/lib/sync/entity-state";

export const CLAVE_CAPAS = "library-capas" as const;
export const VERSION_REGISTRO = 1 as const;

/** Insignias honestas por archivo: dónde está y si las dos copias difieren. */
export type Insignia = "maggabox" | "drive" | "ambos" | "difiere" | "fuera-de-linea";

export interface CapaPuntero {
  id: string;
  nombre: string;
  nodo: string;
  ruta: string;
  driveCarpetaId: string | null;
  canal: string;
  actualizado?: string;
}

export interface RegistroCapas {
  version: number;
  capas: CapaPuntero[];
  actualizado: string;
}

export interface ArchivoCapa {
  nombre: string;
  ruta: string;
  tamano?: number;
  sha256?: string;
  idDrive?: string;
  mtime?: string;
}

export interface EtapaCapa {
  nombre: string;
  archivos: ArchivoCapa[];
}

export interface ProyectoCapa {
  nombre: string;
  etapas: EtapaCapa[];
}

export interface CategoriaCapa {
  nombre: string;
  proyectos: ProyectoCapa[];
}

export interface ManifiestoCapa {
  version: number;
  capaId: string;
  generado: string;
  categorias: CategoriaCapa[];
}

export interface ArchivoVista extends ArchivoCapa {
  insignia: Insignia;
}

export interface EtapaVista {
  nombre: string;
  archivos: ArchivoVista[];
}

export interface ProyectoVista {
  nombre: string;
  etapas: EtapaVista[];
}

export interface CategoriaVista {
  nombre: string;
  proyectos: ProyectoVista[];
}

export interface FuentesCapa {
  nodoEnLinea: boolean;
  driveConectado: boolean;
  manifiestoNodo: ManifiestoCapa | null;
  manifiestoDrive: ManifiestoCapa | null;
}

export interface CapaVista {
  puntero: CapaPuntero;
  categorias: CategoriaVista[];
  insignias: Record<Insignia, number>;
  avisos: string[];
  vacia: boolean;
}

export interface ResultadoCapas {
  capas: CapaVista[];
  avisos: string[];
}

/** Semilla que la dirección fijó para Maggasukha (architecture §3 BIB1201B). */
export const PUNTERO_PRODUCCION_STARSEED: CapaPuntero = {
  id: "produccion-starseed",
  nombre: "Producción StarSeed",
  nodo: "maggabox",
  ruta: "capas_privadas/maggasukha/produccion-starseed",
  driveCarpetaId: "1VdO_wGAMjJM4bGoIRIF_WovlZyYMuwqY",
  canal: "Producción audiovisual · diseño",
};

/** Registro inicial con la semilla de Producción StarSeed (puro). */
export function registroSemilla(ahora: string = new Date().toISOString()): RegistroCapas {
  return {
    version: VERSION_REGISTRO,
    capas: [{ ...PUNTERO_PRODUCCION_STARSEED }],
    actualizado: ahora,
  };
}

function texto(valor: unknown): string | undefined {
  return typeof valor === "string" && valor.trim() !== "" ? valor.trim() : undefined;
}

function numero(valor: unknown, porDefecto: number): number {
  return typeof valor === "number" && Number.isFinite(valor) ? valor : porDefecto;
}

function numeroOpcional(valor: unknown): number | undefined {
  return typeof valor === "number" && Number.isFinite(valor) ? valor : undefined;
}

function esObjeto(valor: unknown): valor is Record<string, unknown> {
  return !!valor && typeof valor === "object" && !Array.isArray(valor);
}

/** Deja el puntero en sus campos permitidos: nada de contenido privado (puro). */
function limpiarPuntero(valor: Record<string, unknown>): CapaPuntero | null {
  const id = texto(valor.id);
  const nombre = texto(valor.nombre);
  if (!id || !nombre) return null;
  return {
    id,
    nombre,
    nodo: texto(valor.nodo) ?? PUNTERO_PRODUCCION_STARSEED.nodo,
    ruta: texto(valor.ruta) ?? "",
    driveCarpetaId: texto(valor.driveCarpetaId) ?? null,
    canal: texto(valor.canal) ?? "",
    ...(texto(valor.actualizado) ? { actualizado: texto(valor.actualizado) } : {}),
  };
}

/**
 * Normaliza lo guardado en entity_state: tolera basura, deduplica por id y
 * garantiza la semilla. Solo devuelve punteros (puro).
 */
export function normalizarRegistro(valor: unknown, ahora: string = new Date().toISOString()): RegistroCapas {
  const mapa = new Map<string, CapaPuntero>();
  const semilla = { ...PUNTERO_PRODUCCION_STARSEED };
  mapa.set(semilla.id, semilla);

  const bruto = esObjeto(valor) && Array.isArray(valor.capas) ? valor.capas : [];
  for (const fila of bruto) {
    if (!esObjeto(fila)) continue;
    const puntero = limpiarPuntero(fila);
    if (!puntero) continue;
    mapa.set(puntero.id, puntero);
  }

  return {
    version: VERSION_REGISTRO,
    capas: [...mapa.values()],
    actualizado: (esObjeto(valor) ? texto(valor.actualizado) : undefined) ?? ahora,
  };
}

function normalizarArchivo(valor: unknown): ArchivoCapa | null {
  if (!esObjeto(valor)) return null;
  const nombre = texto(valor.nombre) ?? texto(valor.titulo);
  if (!nombre) return null;
  const sha256 = texto(valor.sha256) ?? texto(valor.sha);
  const idDrive = texto(valor.idDrive) ?? texto(valor.driveId);
  const mtime = texto(valor.mtime) ?? texto(valor.modificado);
  const tamano = numeroOpcional(valor.tamano) ?? numeroOpcional(valor.bytes) ?? numeroOpcional(valor.tam);
  return {
    nombre,
    ruta: texto(valor.ruta) ?? nombre,
    ...(tamano !== undefined ? { tamano } : {}),
    ...(sha256 ? { sha256: sha256.toLowerCase() } : {}),
    ...(idDrive ? { idDrive } : {}),
    ...(mtime ? { mtime } : {}),
  };
}

function normalizarEtapa(valor: unknown): EtapaCapa | null {
  if (!esObjeto(valor)) return null;
  const nombre = texto(valor.nombre) ?? texto(valor.titulo);
  if (!nombre) return null;
  const archivos = Array.isArray(valor.archivos)
    ? valor.archivos.map(normalizarArchivo).filter((a): a is ArchivoCapa => a !== null)
    : [];
  return { nombre, archivos };
}

function normalizarProyecto(valor: unknown): ProyectoCapa | null {
  if (!esObjeto(valor)) return null;
  const nombre = texto(valor.nombre) ?? texto(valor.titulo);
  if (!nombre) return null;
  const etapas = Array.isArray(valor.etapas)
    ? valor.etapas.map(normalizarEtapa).filter((e): e is EtapaCapa => e !== null)
    : [];
  return { nombre, etapas };
}

function normalizarCategoria(valor: unknown): CategoriaCapa | null {
  if (!esObjeto(valor)) return null;
  const nombre = texto(valor.nombre) ?? texto(valor.titulo);
  if (!nombre) return null;
  const proyectos = Array.isArray(valor.proyectos)
    ? valor.proyectos.map(normalizarProyecto).filter((p): p is ProyectoCapa => p !== null)
    : [];
  return { nombre, proyectos };
}

/** Forma tolerante del manifiesto.json de una capa; null si no es un manifiesto. */
export function normalizarManifiesto(valor: unknown): ManifiestoCapa | null {
  if (!esObjeto(valor) || !Array.isArray(valor.categorias)) return null;
  const categorias = valor.categorias
    .map(normalizarCategoria)
    .filter((c): c is CategoriaCapa => c !== null);
  return {
    version: numero(valor.version, 1),
    capaId: texto(valor.capaId) ?? texto(valor.id) ?? "capa",
    generado: texto(valor.generado) ?? texto(valor.actualizado) ?? "",
    categorias,
  };
}

/** Valida la estructura mínima de un manifiesto de capa (puro). */
export function validarManifiesto(data: unknown): boolean {
  return normalizarManifiesto(data) !== null;
}

interface EntradaAplanada {
  categoria: string;
  proyecto: string;
  etapa: string;
  archivo: ArchivoCapa;
}

const SEPARADOR = "\u0000";

function aplanar(manifiesto: ManifiestoCapa | null): Map<string, EntradaAplanada> {
  const salida = new Map<string, EntradaAplanada>();
  if (!manifiesto) return salida;
  for (const categoria of manifiesto.categorias) {
    for (const proyecto of categoria.proyectos) {
      for (const etapa of proyecto.etapas) {
        for (const archivo of etapa.archivos) {
          const clave = [categoria.nombre, proyecto.nombre, etapa.nombre, archivo.nombre].join(SEPARADOR);
          if (!salida.has(clave)) {
            salida.set(clave, { categoria: categoria.nombre, proyecto: proyecto.nombre, etapa: etapa.nombre, archivo });
          }
        }
      }
    }
  }
  return salida;
}

/**
 * Insignia de un archivo según las copias del nodo y de Drive. Si solo está en
 * el nodo y el nodo no responde, se dice «fuera de línea» (no se finge nada).
 */
export function calcularInsignia(
  nodo: ArchivoCapa | null,
  drive: ArchivoCapa | null,
  nodoEnLinea: boolean,
): Insignia | null {
  if (!nodo && !drive) return null;
  if (!nodo) return "drive";
  if (!drive) return nodoEnLinea ? "maggabox" : "fuera-de-linea";
  if (nodo.sha256 && drive.sha256) return nodo.sha256 === drive.sha256 ? "ambos" : "difiere";
  if (nodo.tamano !== undefined && drive.tamano !== undefined) {
    return nodo.tamano === drive.tamano ? "ambos" : "difiere";
  }
  return "ambos";
}

function insigniasVacias(): Record<Insignia, number> {
  return { maggabox: 0, drive: 0, ambos: 0, difiere: 0, "fuera-de-linea": 0 };
}

type ArbolCategorias = Map<string, Map<string, Map<string, ArchivoVista[]>>>;

function ponerEnArbol(arbol: ArbolCategorias, entrada: EntradaAplanada, archivo: ArchivoVista): void {
  let proyectos = arbol.get(entrada.categoria);
  if (!proyectos) { proyectos = new Map(); arbol.set(entrada.categoria, proyectos); }
  let etapas = proyectos.get(entrada.proyecto);
  if (!etapas) { etapas = new Map(); proyectos.set(entrada.proyecto, etapas); }
  let archivos = etapas.get(entrada.etapa);
  if (!archivos) { archivos = []; etapas.set(entrada.etapa, archivos); }
  archivos.push(archivo);
}

function convertirArbol(arbol: ArbolCategorias): CategoriaVista[] {
  const categorias: CategoriaVista[] = [];
  for (const [nombre, proyectos] of arbol) {
    const proyectosVista: ProyectoVista[] = [];
    for (const [nombreProyecto, etapas] of proyectos) {
      const etapasVista: EtapaVista[] = [];
      for (const [nombreEtapa, archivos] of etapas) etapasVista.push({ nombre: nombreEtapa, archivos });
      proyectosVista.push({ nombre: nombreProyecto, etapas: etapasVista });
    }
    categorias.push({ nombre, proyectos: proyectosVista });
  }
  return categorias;
}

/** Fusiona la verdad del nodo y la de Drive en una sola vista con insignias (puro). */
export function fusionarFuentes(puntero: CapaPuntero, fuentes: FuentesCapa): CapaVista {
  const nodo = aplanar(fuentes.manifiestoNodo);
  const drive = aplanar(fuentes.manifiestoDrive);
  const claves = new Set([...nodo.keys(), ...drive.keys()]);
  const insignias = insigniasVacias();
  const arbol: ArbolCategorias = new Map();
  let total = 0;

  for (const clave of claves) {
    const enNodo = nodo.get(clave) ?? null;
    const enDrive = drive.get(clave) ?? null;
    if (!enNodo && !enDrive) continue;
    const insignia = calcularInsignia(enNodo?.archivo ?? null, enDrive?.archivo ?? null, fuentes.nodoEnLinea);
    if (!insignia) continue;
    const base = enNodo ?? enDrive;
    if (!base) continue;
    const archivo: ArchivoVista = { ...base.archivo, insignia };
    if (!archivo.idDrive && enDrive?.archivo.idDrive) archivo.idDrive = enDrive.archivo.idDrive;
    insignias[insignia] += 1;
    total += 1;
    ponerEnArbol(arbol, base, archivo);
  }

  const avisos: string[] = [];
  if (!fuentes.nodoEnLinea && !fuentes.driveConectado) {
    avisos.push("Ni la Maggabox ni Google Drive están disponibles ahora mismo: no se puede mostrar el árbol de esta capa.");
  } else if (!fuentes.nodoEnLinea) {
    avisos.push("La Maggabox está fuera de línea; se muestra lo que hay en Drive.");
  } else if (!fuentes.driveConectado) {
    avisos.push("Google Drive no está conectado; se muestra lo que hay en la Maggabox.");
  }
  if (!fuentes.manifiestoNodo && !fuentes.manifiestoDrive) {
    avisos.push("Todavía no hay un manifiesto.json de esta capa en la Maggabox ni en Drive.");
  } else if (total === 0) {
    avisos.push("El manifiesto de esta capa no tiene archivos todavía.");
  }

  return { puntero, categorias: convertirArbol(arbol), insignias, avisos, vacia: total === 0 };
}

/** Vista de todas las capas de la cuenta; nunca calla una capa vacía (puro). */
export function fusionarCapas(
  capas: CapaPuntero[],
  fuentes: Record<string, FuentesCapa | undefined>,
): ResultadoCapas {
  const sinFuentes: FuentesCapa = {
    nodoEnLinea: false,
    driveConectado: false,
    manifiestoNodo: null,
    manifiestoDrive: null,
  };
  const vistas = capas.map((capa) => fusionarFuentes(capa, fuentes[capa.id] ?? sinFuentes));
  const avisos = vistas.length === 0 ? ["Tu cuenta no tiene capas registradas todavía."] : [];
  return { capas: vistas, avisos };
}

// ── Registro por cuenta (entity_state) ──────────────────────────────────────

export interface LecturaRegistro {
  registro: RegistroCapas;
  existe: boolean;
  error: string | null;
}

/** Lee el registro de capas de la cuenta; sin fila devuelve la semilla. */
export async function leerRegistroCapas(ref: EntityRef): Promise<LecturaRegistro> {
  const lectura = await getEntityStateChecked<unknown>(ref, CLAVE_CAPAS);
  return {
    registro: normalizarRegistro(lectura.row?.value),
    existe: lectura.row !== null,
    error: lectura.error,
  };
}

/** Guarda SOLO punteros normalizados; devuelve el error real si lo hubo. */
export async function guardarRegistroCapas(ref: EntityRef, registro: RegistroCapas): Promise<string | null> {
  const limpio = normalizarRegistro(registro, registro.actualizado);
  const escritura = await setEntityStateChecked(ref, CLAVE_CAPAS, limpio);
  return escritura.error;
}

/** Lee o siembra el registro de la cuenta una sola vez (idempotente). */
export async function asegurarRegistroCapas(ref: EntityRef): Promise<LecturaRegistro> {
  const lectura = await leerRegistroCapas(ref);
  if (lectura.error || lectura.existe) return lectura;
  const error = await guardarRegistroCapas(ref, lectura.registro);
  return { ...lectura, existe: error === null, error };
}
