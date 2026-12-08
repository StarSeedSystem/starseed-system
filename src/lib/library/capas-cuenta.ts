// src/lib/library/capas-cuenta.ts
// BIB1201B · «Capas de mi cuenta»: registro por cuenta con SOLO punteros y
// lectura del árbol vivo (categorías → proyectos → etapas → archivos) desde el
// manifiesto de cada capa. El contenido privado nunca va a Supabase: aquí solo
// viven los punteros y la lógica pura que ordena lo que devuelve el transporte
// de neurona/relevo o Drive con el token del usuario.
// (BIB1201Bd parte 1 de 2)

import { currentUserRef, getEntityStateChecked, setEntityStateChecked, type EntityRef } from "@/lib/sync/entity-state";

export const CAPAS_CUENTA_KEY = "library-capas";

/** Insignias honestas por archivo: de dónde se puede abrir y si difiere. */
export type Insignia = "maggabox" | "drive" | "ambos" | "difiere" | "fuera-de-linea";

export type OrigenEntrada = "maggabox" | "drive" | "ambos" | "conflicto" | "ausente";
export type TipoEntrada = "archivo" | "carpeta" | "pesado_indice";

/** Puntero de una capa: nada de contenido privado, solo cómo llegar a ella. */
export interface CapaCuenta {
  id: string;
  nombre: string;
  /** Nodo que la administra (p. ej. «maggabox»). */
  nodo: string;
  /** Ruta relativa dentro del nodo. */
  rutaRelativa: string;
  /** Id de la carpeta raíz en Drive, si la capa está espejada. */
  driveIdRaiz: string | null;
  /** Canal de MetaGenesis que la administra. */
  canal: string;
  estado: "activa" | "propuesta" | "pausada";
  actualizado?: string;
}

export interface CapasCuentaDoc {
  version: 1;
  capas: CapaCuenta[];
}

/** Semilla contractual de la cuenta: Producción StarSeed. */
export const SEMILLA_PRODUCCION_STARSEED: CapaCuenta = {
  id: "produccion-starseed",
  nombre: "Producción StarSeed",
  nodo: "maggabox",
  rutaRelativa: "capas_privadas/maggasukha/produccion-starseed",
  driveIdRaiz: "1VdO_wGAMjJM4bGoIRIF_WovlZyYMuwqY",
  canal: "Producción audiovisual · diseño",
  estado: "activa",
};

/** Documento inicial: la semilla, sin inventar capas que no existan. */
export function docCapasInicial(): CapasCuentaDoc {
  return { version: 1, capas: [{ ...SEMILLA_PRODUCCION_STARSEED }] };
}

function texto(valor: unknown): string {
  return typeof valor === "string" ? valor.trim() : "";
}

function numero(valor: unknown): number | undefined {
  return typeof valor === "number" && Number.isFinite(valor) ? valor : undefined;
}

function normalizarEstado(valor: unknown): CapaCuenta["estado"] {
  return valor === "propuesta" || valor === "pausada" ? valor : "activa";
}

/** Normaliza un puntero crudo; null si no tiene id o nombre con los que operar. */
export function normalizarCapa(raw: unknown): CapaCuenta | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const id = texto(r.id);
  const nombre = texto(r.nombre);
  if (!id || !nombre) return null;
  const drive = texto(r.driveIdRaiz ?? r.driveId ?? r.drive_id_raiz);
  return {
    id,
    nombre,
    nodo: texto(r.nodo) || "maggabox",
    rutaRelativa: texto(r.rutaRelativa ?? r.ruta_relativa ?? r.ruta).replace(/^\/+/, ""),
    driveIdRaiz: drive || null,
    canal: texto(r.canal ?? r.canalMetagenesis ?? r.canal_metagenesis) || "General",
    estado: normalizarEstado(r.estado),
    ...(texto(r.actualizado) ? { actualizado: texto(r.actualizado) } : {}),
  };
}

/** Une listas de capas por id; lo nuevo pisa solo los campos que trae. */
export function fusionarCapas(actuales: CapaCuenta[], nuevas: CapaCuenta[]): CapaCuenta[] {
  const mapa = new Map<string, CapaCuenta>();
  for (const capa of actuales) mapa.set(capa.id, { ...capa });
  for (const capa of nuevas) {
    const previa = mapa.get(capa.id);
    mapa.set(capa.id, previa ? { ...previa, ...capa } : { ...capa });
  }
  return [...mapa.values()].sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
}

/** Completa la semilla con lo que traiga el documento sin perder sus valores canónicos. */
function completarSemilla(raw: Record<string, unknown>, capa: CapaCuenta): CapaCuenta {
  const canal = texto(raw.canal ?? raw.canalMetagenesis ?? raw.canal_metagenesis);
  const estado = raw.estado;
  return {
    ...SEMILLA_PRODUCCION_STARSEED,
    nombre: capa.nombre,
    nodo: texto(raw.nodo) || SEMILLA_PRODUCCION_STARSEED.nodo,
    rutaRelativa: capa.rutaRelativa || SEMILLA_PRODUCCION_STARSEED.rutaRelativa,
    driveIdRaiz: capa.driveIdRaiz ?? SEMILLA_PRODUCCION_STARSEED.driveIdRaiz,
    canal: canal || SEMILLA_PRODUCCION_STARSEED.canal,
    estado: estado === "propuesta" || estado === "pausada" || estado === "activa"
      ? normalizarEstado(estado)
      : SEMILLA_PRODUCCION_STARSEED.estado,
    ...(capa.actualizado ? { actualizado: capa.actualizado } : {}),
  };
}

/**
 * Normaliza el documento guardado en `entity_state(user:<uid>, 'library-capas')`.
 * La semilla siempre está presente: si falta, se añade sin duplicar.
 */
export function normalizarDocCapas(raw: unknown): CapasCuentaDoc {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const lista = Array.isArray(r.capas) ? r.capas : [];
  const capas: CapaCuenta[] = [];
  for (const item of lista) {
    const capa = normalizarCapa(item);
    if (!capa) continue;
    capas.push(
      capa.id === SEMILLA_PRODUCCION_STARSEED.id
        ? completarSemilla(item as Record<string, unknown>, capa)
        : capa,
    );
  }
  return { version: 1, capas: fusionarCapas([{ ...SEMILLA_PRODUCCION_STARSEED }], capas) };
}

export function capasUsuarioRef(userId: string): EntityRef {
  return { kind: "user", id: userId };
}

export interface CargaCapas {
  doc: CapasCuentaDoc;
  /** null si se pudo leer (o no hay fila todavía); mensaje legible si falló. */
  error: string | null;
  /** false si no hay sesión: no se puede escribir el registro en la cuenta. */
  sesion: boolean;
}

/** Lee el registro de la cuenta. Nunca lanza; sin sesión devuelve la semilla. */
export async function cargarDocCapas(ref?: EntityRef | null): Promise<CargaCapas> {
  const destino = ref ?? (await currentUserRef());
  if (!destino) return { doc: docCapasInicial(), error: null, sesion: false };
  const { row, error } = await getEntityStateChecked<CapasCuentaDoc>(destino, CAPAS_CUENTA_KEY);
  if (error) return { doc: docCapasInicial(), error, sesion: true };
  return { doc: normalizarDocCapas(row?.value), error: null, sesion: true };
}

/** Guarda el registro en la cuenta. Devuelve el error legible o null si fue bien. */
export async function guardarDocCapas(doc: CapasCuentaDoc, ref?: EntityRef | null): Promise<string | null> {
  const destino = ref ?? (await currentUserRef());
  if (!destino) return "Inicia sesión para guardar las capas de tu cuenta.";
  const normalizado = normalizarDocCapas(doc);
  const { error } = await setEntityStateChecked(destino, CAPAS_CUENTA_KEY, normalizado);
  return error;
}

/** Añade o actualiza una capa en el registro de la cuenta y lo guarda. */
export async function registrarCapaCuenta(capa: CapaCuenta, ref?: EntityRef | null): Promise<CargaCapas> {
  const actual = await cargarDocCapas(ref);
  const doc: CapasCuentaDoc = { version: 1, capas: fusionarCapas(actual.doc.capas, [capa]) };
  const error = await guardarDocCapas(doc, ref);
  return { doc, error, sesion: actual.sesion };
}

/** Una entrada del `manifiesto.json` que escribe BIB1201C en la raíz de la capa. */
export interface EntradaManifiesto {
  nombre: string;
  rutaRelativa: string;
  driveId: string | null;
  sha256: string;
  sizeBytes?: number;
  mtime?: string | null;
  origen: OrigenEntrada;
  tipo: TipoEntrada;
  variacion?: number;
  ausenteDesde?: string | null;
}

function normalizarOrigen(valor: unknown): OrigenEntrada {
  if (valor === "maggabox" || valor === "drive" || valor === "ambos" || valor === "conflicto" || valor === "ausente") {
    return valor;
  }
  return "maggabox";
}

function normalizarTipo(valor: unknown): TipoEntrada {
  return valor === "carpeta" || valor === "pesado_indice" ? valor : "archivo";
}

/** Acepta `{entradas:[…]}` (formato de BIB1201C) o una lista suelta. No lanza. */
export function normalizarEntradas(raw: unknown): EntradaManifiesto[] {
  const contenedor = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const lista = Array.isArray(contenedor.entradas) ? contenedor.entradas : Array.isArray(raw) ? raw : [];
  const salida: EntradaManifiesto[] = [];
  for (const item of lista) {
    if (!item || typeof item !== "object") continue;
    const r = item as Record<string, unknown>;
    const rutaRelativa = texto(r.rutaRelativa ?? r.ruta_relativa ?? r.ruta).replace(/^\/+/, "");
    if (!rutaRelativa) continue;
    const nombre = texto(r.nombre) || rutaRelativa.split("/").pop() || rutaRelativa;
    const driveId = texto(r.driveId ?? r.drive_id);
    const sha256 = texto(r.sha256);
    const sizeBytes = numero(r.sizeBytes ?? r.size_bytes);
    const mtime = texto(r.mtime);
    const ausenteDesde = texto(r.ausenteDesde ?? r.ausente_desde);
    const variacion = numero(r.variacion);
    salida.push({
      nombre,
      rutaRelativa,
      driveId: driveId || null,
      sha256,
      ...(sizeBytes !== undefined ? { sizeBytes } : {}),
      ...(mtime ? { mtime } : {}),
      origen: normalizarOrigen(r.origen),
      tipo: normalizarTipo(r.tipo),
      ...(variacion !== undefined ? { variacion } : {}),
      ...(ausenteDesde ? { ausenteDesde } : {}),
    });
  }
  return salida.sort((a, b) => a.rutaRelativa.localeCompare(b.rutaRelativa, "es"));
}

/** Valida la estructura mínima del manifiesto de una capa. */
export function validarManifiesto(data: unknown): boolean {
  if (!data || typeof data !== "object") return false;
  const r = data as Record<string, unknown>;
  if (Array.isArray(r.entradas)) return true;
  return Array.isArray(r.categorias);
}

/** ¿Los dos lados tienen el mismo contenido? Sin datos no se finge «ambos». */
function mismoContenido(a: EntradaManifiesto, b: EntradaManifiesto): boolean {
  if (a.sha256 && b.sha256) return a.sha256 === b.sha256;
  if (a.sizeBytes !== undefined && b.sizeBytes !== undefined) return a.sizeBytes === b.sizeBytes;
  return false;
}

/**
 * Fusiona lo que devuelve el nodo y lo que devuelve Drive en una sola lista:
 * · solo en el nodo → maggabox · solo en Drive → drive
 * · en ambos e iguales → ambos · en ambos y distintos → conflicto («difiere»)
 */
export function fusionarManifiestos(
  desdeNodo: EntradaManifiesto[],
  desdeDrive: EntradaManifiesto[],
): EntradaManifiesto[] {
  const mapa = new Map<string, EntradaManifiesto>();
  for (const entrada of desdeNodo) {
    mapa.set(entrada.rutaRelativa, { ...entrada, origen: entrada.driveId ? "ambos" : "maggabox" });
  }
  for (const entrada of desdeDrive) {
    const nodo = mapa.get(entrada.rutaRelativa);
    if (!nodo) {
      mapa.set(entrada.rutaRelativa, { ...entrada, origen: "drive" });
      continue;
    }
    mapa.set(entrada.rutaRelativa, {
      ...nodo,
      driveId: entrada.driveId ?? nodo.driveId,
      origen: mismoContenido(nodo, entrada) ? "ambos" : "conflicto",
    });
  }
  return [...mapa.values()].sort((a, b) => a.rutaRelativa.localeCompare(b.rutaRelativa, "es"));
}

export interface ArchivoNodo {
  nombre: string;
  rutaRelativa: string;
  insignia: Insignia;
  driveId: string | null;
  sizeBytes?: number;
  mtime?: string | null;
  /** Enlace para abrir el Doc en Drive (si tiene id). */
  enlaceDrive: string | null;
  ausenteDesde?: string | null;
}

export interface EtapaNodo {
  nombre: string;
  rutaRelativa: string;
  archivos: ArchivoNodo[];
}

export interface ProyectoNodo {
  nombre: string;
  rutaRelativa: string;
  etapas: EtapaNodo[];
  /** Archivos que viven directamente en el proyecto, sin etapa. */
  archivos: ArchivoNodo[];
}

export interface CategoriaNodo {
  nombre: string;
  rutaRelativa: string;
  proyectos: ProyectoNodo[];
  /** Archivos que viven directamente en la categoría, sin proyecto. */
  archivos: ArchivoNodo[];
}

const IGNORADAS = new Set(["manifiesto.json", ".keep", ".ds_store"]);

function esIgnorable(ruta: string): boolean {
  return ruta.split("/").some((parte) => IGNORADAS.has(parte.toLowerCase()));
}

function porNombre(a: { nombre: string }, b: { nombre: string }): number {
  return a.nombre.localeCompare(b.nombre, "es");
}

/** Traduce `origen` a la insignia visible; si el nodo está fuera de línea, no se miente. */
export function insigniaDe(origen: OrigenEntrada, nodoEnLinea = true): Insignia {
  if (origen === "ambos") return nodoEnLinea ? "ambos" : "drive";
  if (origen === "drive") return "drive";
  // «conflicto» lo dice el manifiesto de la sincronía: aunque el nodo no esté en
  // línea, la copia de Drive se puede abrir y el aviso de que difieren sigue siendo cierto.
  if (origen === "conflicto") return "difiere";
  if (origen === "ausente") return "fuera-de-linea";
  return nodoEnLinea ? "maggabox" : "fuera-de-linea";
}

/** Texto legible de cada insignia (lo usa la vista y las pruebas). */
export function etiquetaInsignia(insignia: Insignia): string {
  switch (insignia) {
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

function archivoDe(entrada: EntradaManifiesto, nodoEnLinea: boolean): ArchivoNodo {
  return {
    nombre: entrada.nombre,
    rutaRelativa: entrada.rutaRelativa,
    insignia: insigniaDe(entrada.origen, nodoEnLinea),
    driveId: entrada.driveId,
    ...(entrada.sizeBytes !== undefined ? { sizeBytes: entrada.sizeBytes } : {}),
    mtime: entrada.mtime ?? null,
    enlaceDrive: entrada.driveId ? `https://drive.google.com/file/d/${entrada.driveId}/view` : null,
    ...(entrada.ausenteDesde ? { ausenteDesde: entrada.ausenteDesde } : {}),
  };
}

/**
 * El manifiesto de BIB1201C puede traer la ruta desde la raíz del nodo
 * (`capas_privadas/maggasukha/produccion-starseed/Proyecto/...`) o ya relativa a
 * la capa. Se acepta igual: si la ruta empieza por el prefijo de la capa, se
 * quita para que el primer nivel del árbol sea de verdad la categoría.
 */
function sinPrefijoDeCapa(ruta: string, prefijo?: string): string {
  const limpia = ruta.replace(/^\/+/, "");
  const base = (prefijo ?? "").replace(/^\/+|\/+$/g, "");
  if (!base || !limpia.startsWith(base + "/")) return limpia;
  return limpia.slice(base.length + 1);
}

/**
 * Construye el árbol categoría → proyecto → etapa → archivo a partir de las
 * rutas relativas del manifiesto. El último tramo es siempre el archivo; las
 * rutas cortas (archivo suelto en la categoría o en el proyecto) no se pierden.
 * `prefijo` es la ruta de la capa en el nodo, para no enseñar `capas_privadas`
 * como si fuera una categoría.
 */
export function construirArbol(
  entradas: EntradaManifiesto[],
  nodoEnLinea = true,
  prefijo?: string,
): CategoriaNodo[] {
  const categorias = new Map<string, CategoriaNodo>();
  for (const entrada of entradas) {
    const ruta = sinPrefijoDeCapa(entrada.rutaRelativa, prefijo);
    if (!ruta || esIgnorable(ruta)) continue;
    const partes = ruta.split("/").filter(Boolean);
    if (partes.length === 0) continue;
    const archivo = archivoDe({ ...entrada, rutaRelativa: ruta }, nodoEnLinea);
    const carpetas = partes.slice(0, -1);
    const nombreCategoria = carpetas[0] ?? "raíz";
    let categoria = categorias.get(nombreCategoria);
    if (!categoria) {
      categoria = { nombre: nombreCategoria, rutaRelativa: nombreCategoria, proyectos: [], archivos: [] };
      categorias.set(nombreCategoria, categoria);
    }
    if (carpetas.length <= 1) {
      categoria.archivos.push(archivo);
      continue;
    }
    const nombreProyecto = carpetas[1];
    let proyecto = categoria.proyectos.find((p) => p.nombre === nombreProyecto);
    if (!proyecto) {
      proyecto = {
        nombre: nombreProyecto,
        rutaRelativa: `${nombreCategoria}/${nombreProyecto}`,
        etapas: [],
        archivos: [],
      };
      categoria.proyectos.push(proyecto);
    }
    if (carpetas.length === 2) {
      proyecto.archivos.push(archivo);
      continue;
    }
    const nombreEtapa = carpetas.slice(2).join("/");
    let etapa = proyecto.etapas.find((e) => e.nombre === nombreEtapa);
    if (!etapa) {
      etapa = {
        nombre: nombreEtapa,
        rutaRelativa: `${nombreCategoria}/${nombreProyecto}/${nombreEtapa}`,
        archivos: [],
      };
      proyecto.etapas.push(etapa);
    }
    etapa.archivos.push(archivo);
  }
  const lista = [...categorias.values()].sort(porNombre);
  for (const categoria of lista) {
    categoria.proyectos.sort(porNombre);
    categoria.archivos.sort(porNombre);
    for (const proyecto of categoria.proyectos) {
      proyecto.etapas.sort(porNombre);
      proyecto.archivos.sort(porNombre);
    }
  }
  return lista;
}

/** Estado explícito de una capa: nunca una lista vacía fingiendo que no hay nada. */
export type EstadoCapa =
  | { tipo: "cargando" }
  | { tipo: "ok"; arbol: CategoriaNodo[]; actualizado: string | null; aviso?: string }
  | { tipo: "sin-datos"; mensaje: string }
  | { tipo: "error"; mensaje: string };

export interface LecturaCapa {
  entradasNodo?: EntradaManifiesto[] | null;
  entradasDrive?: EntradaManifiesto[] | null;
  nodoEnLinea: boolean;
  driveConectado: boolean;
  actualizado?: string | null;
  error?: string | null;
  /** Ruta de la capa en el nodo, para recortar el prefijo de las entradas. */
  prefijo?: string;
}

function tieneDatos(lista: EntradaManifiesto[] | null | undefined): lista is EntradaManifiesto[] {
  return Array.isArray(lista) && lista.length > 0;
}

/**
 * Decide qué se puede enseñar y con qué honestidad, según qué lados respondieron.
 * La regla de oro: si no hay datos, se dice POR QUÉ, no se dibuja un árbol vacío.
 */
export function resolverEstadoCapa(lectura: LecturaCapa): EstadoCapa {
  if (lectura.error) return { tipo: "error", mensaje: lectura.error };
  const nodo = tieneDatos(lectura.entradasNodo) ? lectura.entradasNodo : null;
  const drive = tieneDatos(lectura.entradasDrive) ? lectura.entradasDrive : null;
  if (!nodo && !drive) {
    if (!lectura.nodoEnLinea && !lectura.driveConectado) {
      return {
        tipo: "sin-datos",
        mensaje: "La Maggabox está fuera de línea y Drive no está conectado: no se puede leer el árbol de la capa todavía.",
      };
    }
    if (!lectura.nodoEnLinea) {
      return {
        tipo: "sin-datos",
        mensaje: "La Maggabox está fuera de línea y Drive no devolvió archivos para esta capa todavía.",
      };
    }
    return {
      tipo: "sin-datos",
      mensaje: "La capa aún no tiene manifiesto.json con archivos. Se verá en cuanto la sincronía lo escriba.",
    };
  }
  const entradas = nodo && drive ? fusionarManifiestos(nodo, drive) : nodo ?? drive ?? [];
  const arbol = construirArbol(entradas, lectura.nodoEnLinea, lectura.prefijo);
  const aviso = !lectura.nodoEnLinea
    ? "Maggabox fuera de línea: lo que solo vive en el nodo aparece como fuera de línea."
    : !lectura.driveConectado
      ? "Drive no está conectado: se muestra solo lo que hay en la Maggabox."
      : undefined;
  return { tipo: "ok", arbol, actualizado: lectura.actualizado ?? null, ...(aviso ? { aviso } : {}) };
}

/** Cuenta archivos del árbol (para el resumen de la cabecera). */
export function contarArchivos(arbol: CategoriaNodo[]): number {
  let total = 0;
  for (const categoria of arbol) {
    total += categoria.archivos.length;
    for (const proyecto of categoria.proyectos) {
      total += proyecto.archivos.length;
      for (const etapa of proyecto.etapas) total += etapa.archivos.length;
    }
  }
  return total;
}
