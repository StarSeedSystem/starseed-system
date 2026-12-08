// Capas de mi cuenta (BIB1201B) — registro por cuenta con SOLO punteros.
// En Supabase vive únicamente el puntero de cada capa (id, nombre, nodo, ruta
// relativa, id de la carpeta raíz de Drive y canal que la administra). El árbol
// y los archivos se leen en vivo del nodo (Maggabox) por el transporte de
// neurona/relevo que ya existe, o de Drive con el token del usuario. Ningún dato
// privado se guarda aquí: este módulo solo compone punteros y estados.
import type { EntityRef } from "@/lib/sync/entity-state";

export type NodoCapa = "maggabox" | "drive" | "neurona";

export type OrigenArchivo = "maggabox" | "drive" | "ambos" | "difiere" | "fuera-de-linea";

export interface PunteroCapa {
  id: string;
  nombre: string;
  nodo: NodoCapa;
  rutaRelativa: string;
  driveRootId?: string;
  canalMetaGenesis?: string;
  versionManifiesto?: number;
  actualizadoEn?: string;
}

export interface RegistroCapasCuenta {
  capas: PunteroCapa[];
  actualizado: string;
}

export interface ArchivoManifiesto {
  id: string;
  nombre: string;
  mime?: string;
  tamaño: number;
  sha256?: string;
  mtime: string;
  origen: OrigenArchivo;
  driveId?: string;
  maggaboxRuta?: string;
  enlaceDrive?: string;
}

export interface EtapaManifiesto {
  id: string;
  nombre: string;
  archivos: ArchivoManifiesto[];
}

export interface ProyectoManifiesto {
  id: string;
  nombre: string;
  etapas: EtapaManifiesto[];
}

export interface CategoriaManifiesto {
  id: string;
  nombre: string;
  proyectos: ProyectoManifiesto[];
}

export interface ManifiestoCapa {
  version: number;
  actualizadoEn: string;
  categorias: CategoriaManifiesto[];
}

export interface ArbolCapaNodo {
  tipo: "categoria" | "proyecto" | "etapa" | "archivo";
  id: string;
  nombre: string;
  hijos?: ArbolCapaNodo[];
  archivo?: ArchivoManifiesto;
  badge?: OrigenArchivo;
}

export type EstadoCapa = "cargando" | "listo" | "error" | "sin-nodo" | "sin-drive";

export interface CapaCuenta {
  puntero: PunteroCapa;
  manifiesto: ManifiestoCapa | null;
  estado: EstadoCapa;
  error?: string;
}

/** Clave del registro por cuenta en `entity_state(user:<uid>, …)`. */
export const CLAVE_REGISTRO_CAPAS = "library-capas";

/** Semilla: la capa de producción de la cuenta, tal como vive en Maggabox y Drive. */
export function crearPunteroProduccionStarSeed(uid: string): PunteroCapa {
  return {
    id: `capa-produccion-${uid}`,
    nombre: "Producción StarSeed",
    nodo: "maggabox",
    rutaRelativa: "capas_privadas/maggasukha/produccion-starseed",
    driveRootId: "1VdO_wGAMjJM4bGoIRIF_WovlZyYMuwqY",
    canalMetaGenesis: "Producción audiovisual · diseño",
    versionManifiesto: 0,
    actualizadoEn: new Date().toISOString(),
  };
}

export function punterosIniciales(uid: string): PunteroCapa[] {
  return [crearPunteroProduccionStarSeed(uid)];
}

export function crearRegistroCapasInicial(uid: string): RegistroCapasCuenta {
  return { capas: punterosIniciales(uid), actualizado: new Date().toISOString() };
}

/** Fusiona registros por `id` (lo entrante gana) sin perder las capas nuevas de cada lado. */
export function fusionarRegistrosCapas(
  actual: RegistroCapasCuenta,
  entrante: RegistroCapasCuenta,
): RegistroCapasCuenta {
  const mapa = new Map<string, PunteroCapa>();
  for (const capa of actual.capas) mapa.set(capa.id, capa);
  for (const capa of entrante.capas) mapa.set(capa.id, capa);
  return { capas: Array.from(mapa.values()), actualizado: new Date().toISOString() };
}

function normalizarPuntero(raw: unknown): PunteroCapa | null {
  if (!raw || typeof raw !== "object") return null;
  const p = raw as Record<string, unknown>;
  if (typeof p.id !== "string" || typeof p.nombre !== "string" || typeof p.rutaRelativa !== "string") return null;
  const nodo: NodoCapa = p.nodo === "drive" || p.nodo === "neurona" ? p.nodo : "maggabox";
  return {
    id: p.id,
    nombre: p.nombre,
    nodo,
    rutaRelativa: p.rutaRelativa,
    driveRootId: typeof p.driveRootId === "string" ? p.driveRootId : undefined,
    canalMetaGenesis: typeof p.canalMetaGenesis === "string" ? p.canalMetaGenesis : undefined,
    versionManifiesto: typeof p.versionManifiesto === "number" ? p.versionManifiesto : undefined,
    actualizadoEn: typeof p.actualizadoEn === "string" ? p.actualizadoEn : undefined,
  };
}

/** Normaliza lo que llega de `entity_state` (dato viejo o corrupto no rompe la vista). */
export function normalizarRegistro(raw: unknown): RegistroCapasCuenta | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as { capas?: unknown; actualizado?: unknown };
  if (!Array.isArray(obj.capas)) return null;
  const capas = obj.capas.map(normalizarPuntero).filter((c): c is PunteroCapa => c !== null);
  return {
    capas,
    actualizado: typeof obj.actualizado === "string" ? obj.actualizado : new Date().toISOString(),
  };
}

export function esFechaISOValida(valor: string): boolean {
  if (typeof valor !== "string") return false;
  const regex = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/;
  if (!regex.test(valor)) return false;
  const d = new Date(valor);
  return !isNaN(d.getTime());
}

export function leerManifiestoDesdeJSON(json: string): ManifiestoCapa | null {
  try {
    const obj = JSON.parse(json) as unknown;
    if (!obj || typeof obj !== "object") return null;
    const m = obj as { version?: unknown; actualizadoEn?: unknown; categorias?: unknown };
    if (typeof m.version !== "number" || typeof m.actualizadoEn !== "string" || !Array.isArray(m.categorias)) {
      return null;
    }
    if (!esFechaISOValida(m.actualizadoEn)) {
      return null;
    }
    return obj as ManifiestoCapa;
  } catch {
    return null;
  }
}

export function badgeToLabel(origen: OrigenArchivo): string {
  switch (origen) {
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

export function badgeToVariant(origen: OrigenArchivo): "default" | "secondary" | "outline" | "destructive" {
  switch (origen) {
    case "maggabox":
      return "default";
    case "drive":
      return "secondary";
    case "ambos":
      return "outline";
    case "difiere":
      return "destructive";
    case "fuera-de-linea":
      return "outline";
  }
}

/** Insignia de un archivo: manda el `origen` del manifiesto; si falta, se infiere. */
export function determinarOrigenDesdeArchivo(archivo: ArchivoManifiesto | null | undefined): OrigenArchivo {
  if (!archivo) return "fuera-de-linea";
  if (archivo.origen) return archivo.origen;
  return determinarOrigenArchivo(!!archivo.maggaboxRuta, !!archivo.driveId, archivo.sha256);
}

export function determinarOrigenArchivo(
  enMaggabox: boolean,
  enDrive: boolean,
  shaMaggabox?: string,
  shaDrive?: string,
): OrigenArchivo {
  if (!enMaggabox && !enDrive) return "fuera-de-linea";
  if (enMaggabox && enDrive) {
    if (shaMaggabox && shaDrive && shaMaggabox !== shaDrive) return "difiere";
    return "ambos";
  }
  return enMaggabox ? "maggabox" : "drive";
}

/** Convierte el manifiesto anidado en el árbol que consume la vista. */
export function construirArbolDesdeManifiesto(manifiesto: ManifiestoCapa): ArbolCapaNodo[] {
  return manifiesto.categorias.map((cat) => ({
    tipo: "categoria" as const,
    id: cat.id,
    nombre: cat.nombre,
    hijos: cat.proyectos.map((proj) => ({
      tipo: "proyecto" as const,
      id: proj.id,
      nombre: proj.nombre,
      hijos: proj.etapas.map((etapa) => ({
        tipo: "etapa" as const,
        id: etapa.id,
        nombre: etapa.nombre,
        hijos: etapa.archivos.map((archivo) => ({
          tipo: "archivo" as const,
          id: archivo.id,
          nombre: archivo.nombre,
          archivo,
          badge: archivo.origen,
        })),
      })),
    })),
  }));
}

/* ── Estados honestos: nunca una lista vacía fingiendo que no hay nada ────── */

export function estadoCapaCargando(puntero: PunteroCapa): CapaCuenta {
  return { puntero, manifiesto: null, estado: "cargando" };
}

export function estadoCapaSinNodo(puntero: PunteroCapa): CapaCuenta {
  return {
    puntero,
    manifiesto: null,
    estado: "sin-nodo",
    error: `El nodo ${puntero.nodo} no está en línea. La capa se leerá desde Drive cuando esté disponible.`,
  };
}

export function estadoCapaSinDrive(puntero: PunteroCapa): CapaCuenta {
  return {
    puntero,
    manifiesto: null,
    estado: "sin-drive",
    error: "La sesión de Drive ha caducado. Reconecta Drive para ver los archivos de la nube.",
  };
}

export function estadoCapaSinFuentes(puntero: PunteroCapa): CapaCuenta {
  return {
    puntero,
    manifiesto: null,
    estado: "sin-nodo",
    error: `El nodo ${puntero.nodo} no está en línea y la sesión de Drive no está disponible. Reconecta Drive o enciende el nodo para ver la capa.`,
  };
}

export function estadoCapaError(puntero: PunteroCapa, error: string): CapaCuenta {
  return { puntero, manifiesto: null, estado: "error", error };
}

export function estadoCapaLista(puntero: PunteroCapa, manifiesto: ManifiestoCapa): CapaCuenta {
  return {
    puntero: { ...puntero, versionManifiesto: manifiesto.version, actualizadoEn: manifiesto.actualizadoEn },
    manifiesto,
    estado: "listo",
  };
}

export function filtrarArbolPorBusqueda(arbol: ArbolCapaNodo[], busqueda: string): ArbolCapaNodo[] {
  const q = busqueda.trim().toLowerCase();
  if (!q) return arbol;

  const filtrarNodo = (nodo: ArbolCapaNodo): ArbolCapaNodo | null => {
    const coincide = nodo.nombre.toLowerCase().includes(q);
    if (nodo.tipo === "archivo") return coincide ? nodo : null;
    const hijos = (nodo.hijos ?? []).map(filtrarNodo).filter((h): h is ArbolCapaNodo => h !== null);
    return coincide || hijos.length > 0 ? { ...nodo, hijos } : null;
  };

  return arbol.map(filtrarNodo).filter((n): n is ArbolCapaNodo => n !== null);
}

export function contarArchivosEnArbol(arbol: ArbolCapaNodo[]): number {
  let total = 0;
  for (const nodo of arbol) {
    if (nodo.tipo === "archivo") total += 1;
    else if (nodo.hijos) total += contarArchivosEnArbol(nodo.hijos);
  }
  return total;
}

export function obtenerEstadisticasCapa(capa: CapaCuenta): {
  categorias: number;
  proyectos: number;
  etapas: number;
  archivos: number;
} {
  if (!capa.manifiesto) return { categorias: 0, proyectos: 0, etapas: 0, archivos: 0 };
  let proyectos = 0;
  let etapas = 0;
  let archivos = 0;
  for (const cat of capa.manifiesto.categorias) {
    proyectos += cat.proyectos.length;
    for (const proj of cat.proyectos) {
      etapas += proj.etapas.length;
      archivos += proj.etapas.reduce((n, etapa) => n + etapa.archivos.length, 0);
    }
  }
  return { categorias: capa.manifiesto.categorias.length, proyectos, etapas, archivos };
}

/* ── Registro por cuenta en entity_state (SOLO punteros) ──────────────────── */

export async function registrarCapasCuenta(
  ref: EntityRef,
  registro: RegistroCapasCuenta,
): Promise<{ ok: boolean; error?: string }> {
  try {
    const { setEntityStateChecked } = await import("@/lib/sync/entity-state");
    const { error } = await setEntityStateChecked(ref, CLAVE_REGISTRO_CAPAS, registro);
    return error ? { ok: false, error } : { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error)?.message };
  }
}

export async function obtenerRegistroCapasCuenta(ref: EntityRef): Promise<RegistroCapasCuenta | null> {
  try {
    const { getEntityStateChecked } = await import("@/lib/sync/entity-state");
    const { row, error } = await getEntityStateChecked<RegistroCapasCuenta>(ref, CLAVE_REGISTRO_CAPAS);
    if (error || !row?.value) return null;
    return normalizarRegistro(row.value);
  } catch {
    return null;
  }
}

/* ── Lectura viva: primero el nodo (transporte de neurona/relevo), luego Drive ─ */

type LecturaCapa =
  | { ok: true; manifiesto: ManifiestoCapa; fuente: "maggabox" | "drive" }
  | { ok: false; motivo: "sin-nodo" | "sin-drive" | "error"; detalle?: string };

async function leerManifiestoDesdeNodo(puntero: PunteroCapa): Promise<LecturaCapa> {
  try {
    const { transporteNeuronaRegistrado } = await import("@/lib/storage/backends");
    const { crearDriverNeurona } = await import("@/lib/storage/neurona-driver");
    const transporte = transporteNeuronaRegistrado(puntero.nodo);
    if (!transporte) return { ok: false, motivo: "sin-nodo" };
    const driver = crearDriverNeurona(transporte, { privado: true });
    const ruta = `${puntero.rutaRelativa.replace(/\/+$/, "")}/manifiesto.json`;
    const res = await driver.obtener(ruta);
    if (!res.ok || !res.bytes) return { ok: false, motivo: "error", detalle: res.error };
    const manifiesto = leerManifiestoDesdeJSON(new TextDecoder().decode(res.bytes));
    if (!manifiesto) return { ok: false, motivo: "error", detalle: "El manifiesto.json del nodo no es válido." };
    return { ok: true, manifiesto, fuente: "maggabox" };
  } catch (e) {
    return { ok: false, motivo: "error", detalle: (e as Error)?.message };
  }
}

async function leerManifiestoDesdeDrive(puntero: PunteroCapa): Promise<LecturaCapa> {
  if (!puntero.driveRootId) return { ok: false, motivo: "sin-drive", detalle: "La capa no tiene carpeta raíz de Drive." };
  try {
    const { tokenVigente } = await import("@/lib/storage/carpetas-remotas");
    const token = await tokenVigente("google-drive");
    if (!token) return { ok: false, motivo: "sin-drive" };
    const { listarArchivosDeCarpeta, descargar } = await import("@/lib/storage/gdrive-driver");
    const lista = await listarArchivosDeCarpeta(token, puntero.driveRootId);
    if (!lista.ok) return { ok: false, motivo: "error", detalle: lista.error };
    const archivo = lista.archivos.find((a) => a.name === "manifiesto.json");
    if (!archivo) return { ok: false, motivo: "error", detalle: "La carpeta de Drive aún no tiene manifiesto.json." };
    const descarga = await descargar(token, archivo.id);
    if (!descarga.ok || !descarga.contenido) return { ok: false, motivo: "error", detalle: descarga.error };
    const manifiesto = leerManifiestoDesdeJSON(descarga.contenido);
    if (!manifiesto) return { ok: false, motivo: "error", detalle: "El manifiesto.json de Drive no es válido." };
    return { ok: true, manifiesto, fuente: "drive" };
  } catch (e) {
    return { ok: false, motivo: "error", detalle: (e as Error)?.message };
  }
}

/** Carga una capa: nodo primero; si no está, Drive con el token del usuario. */
export async function cargarCapa(puntero: PunteroCapa): Promise<CapaCuenta> {
  if (puntero.nodo === "drive") {
    const drive = await leerManifiestoDesdeDrive(puntero);
    if (drive.ok) return estadoCapaLista(puntero, drive.manifiesto);
    if (drive.motivo === "sin-drive") return estadoCapaSinDrive(puntero);
    return estadoCapaError(puntero, drive.detalle || "No se pudo leer la capa desde Drive.");
  }
  const nodo = await leerManifiestoDesdeNodo(puntero);
  if (nodo.ok) return estadoCapaLista(puntero, nodo.manifiesto);
  const drive = await leerManifiestoDesdeDrive(puntero);
  if (drive.ok) return estadoCapaLista(puntero, drive.manifiesto);
  if (nodo.motivo === "sin-nodo") {
    if (drive.motivo === "sin-drive") return estadoCapaSinFuentes(puntero);
    return estadoCapaSinNodo(puntero);
  }
  if (drive.motivo === "sin-drive") return estadoCapaSinDrive(puntero);
  return estadoCapaError(puntero, nodo.detalle || drive.detalle || "No se pudo leer la capa.");
}

/** Lee (o siembra) el registro de la cuenta y devuelve todas sus capas cargadas. */
export async function cargarCapasDeCuenta(uid: string): Promise<CapaCuenta[]> {
  const ref: EntityRef = { kind: "user", id: uid };
  let registro = await obtenerRegistroCapasCuenta(ref);
  if (!registro || registro.capas.length === 0) {
    registro = crearRegistroCapasInicial(uid);
    await registrarCapasCuenta(ref, registro);
  }
  return Promise.all(registro.capas.map((puntero) => cargarCapa(puntero)));
}
