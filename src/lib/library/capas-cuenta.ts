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

export interface FuentesCapa {
  nodo: ManifiestoCapa | null;
  drive: ManifiestoCapa | null;
  nodoFueraDeLinea?: boolean;
  driveSinSesion?: boolean;
}

export interface EstadoCapa {
  capa: CapaCuenta;
  manifiesto: ManifiestoCapa | null;
  arbol: NodoArbolCapa[];
  totalArchivos: number;
  nodoEnLinea: boolean;
  driveEnLinea: boolean;
  aviso: string | null;
}

export type MotivoFuente = "sin-sesion" | "sin-nodo" | "sin-manifiesto" | "sesion-caducada" | "error";

export interface ResultadoManifiesto {
  ok: boolean;
  manifiesto: ManifiestoCapa | null;
  motivo: MotivoFuente | null;
  detalle?: string;
}

/* ── Reglas puras: validación, registro e insignias ─────────────────────── */

function esObjeto(valor: unknown): valor is Record<string, unknown> {
  return typeof valor === "object" && valor !== null && !Array.isArray(valor);
}

function esOrigen(valor: unknown): valor is OrigenEntrada {
  return typeof valor === "string" && (ORIGENES as readonly string[]).includes(valor);
}

function esTipoEntrada(valor: unknown): valor is TipoEntrada {
  return typeof valor === "string" && (TIPOS_ENTRADA as readonly string[]).includes(valor);
}

function esEntradaValida(valor: unknown): valor is EntradaManifiesto {
  if (!esObjeto(valor)) return false;
  return (
    typeof valor.nombre === "string" &&
    typeof valor.ruta_relativa === "string" &&
    valor.ruta_relativa.length > 0 &&
    esOrigen(valor.origen) &&
    esTipoEntrada(valor.tipo)
  );
}

/** Valida el manifiesto.json de una capa (BIB1201C). Solo estructura, sin I/O. */
export function validarManifiesto(data: unknown): data is ManifiestoCapa {
  if (!esObjeto(data)) return false;
  if (data.version !== 1) return false;
  if (typeof data.capa_id !== "string" || typeof data.capa_nombre !== "string") return false;
  if (typeof data.actualizado !== "string") return false;
  if (!Array.isArray(data.entradas)) return false;
  return data.entradas.every(esEntradaValida);
}

function nodoValido(valor: unknown): NodoCapa {
  return valor === "a1" || valor === "neurona" ? valor : "maggabox";
}

/** Normaliza un puntero suelto del registro; null si no es un puntero válido. */
export function normalizarCapa(valor: unknown): CapaCuenta | null {
  if (!esObjeto(valor)) return null;
  if (typeof valor.id !== "string" || !valor.id) return null;
  if (typeof valor.nombre !== "string" || !valor.nombre) return null;
  if (typeof valor.ruta !== "string" || !valor.ruta) return null;
  const ruta = valor.ruta.replace(/\/+$/, "");
  const rutaManifiesto =
    typeof valor.rutaManifiesto === "string" && valor.rutaManifiesto
      ? valor.rutaManifiesto
      : `${ruta}/manifiesto.json`;
  const estado =
    valor.estado === "activa" || valor.estado === "pausada" ? valor.estado : "propuesta";
  return {
    id: valor.id,
    nombre: valor.nombre,
    nodo: nodoValido(valor.nodo),
    ruta,
    rutaManifiesto,
    driveFolderId: typeof valor.driveFolderId === "string" ? valor.driveFolderId : null,
    canal: typeof valor.canal === "string" ? valor.canal : null,
    estado,
    actualizado: typeof valor.actualizado === "string" ? valor.actualizado : null,
  };
}

/** Acepta `{ capas: [...] }` o un array; filtra punteros inválidos y deduplica por id. */
export function normalizarCapas(valor: unknown): CapaCuenta[] {
  const crudas = Array.isArray(valor)
    ? valor
    : esObjeto(valor) && Array.isArray(valor.capas)
      ? valor.capas
      : [];
  const porId = new Map<string, CapaCuenta>();
  for (const cruda of crudas) {
    const capa = normalizarCapa(cruda);
    if (capa && !porId.has(capa.id)) porId.set(capa.id, capa);
  }
  return fusionarConSemilla([...porId.values()]);
}

/** Añade la semilla de Producción StarSeed si la cuenta todavía no la tiene. */
export function fusionarConSemilla(capas: CapaCuenta[]): CapaCuenta[] {
  const porId = new Map(capas.map((c) => [c.id, c] as const));
  const semilla = porId.get(SEMILLA_PRODUCCION_STARSEED.id) ?? SEMILLA_PRODUCCION_STARSEED;
  const resto = [...porId.values()].filter((c) => c.id !== SEMILLA_PRODUCCION_STARSEED.id);
  return [semilla, ...resto];
}

/** Traduce el origen del manifiesto a la insignia visible por archivo. */
export function insigniaDeOrigen(origen: OrigenEntrada): Insignia {
  switch (origen) {
    case "maggabox":
      return "maggabox";
    case "drive":
      return "drive";
    case "ambos":
      return "ambos";
    case "conflicto":
      return "difiere";
    case "ausente":
    default:
      return "fuera-de-linea";
  }
}

/** URL para abrir un archivo de Drive por su id (null si falta el id). */
export function urlDriveArchivo(driveId: string | null): string | null {
  return driveId ? `https://drive.google.com/file/d/${driveId}/view` : null;
}

/* ── Fusión de manifiestos (nodo ↔ Drive) ───────────────────────────────── */

function mismoContenido(a: EntradaManifiesto, b: EntradaManifiesto): boolean {
  if (a.sha256 && b.sha256) return a.sha256 === b.sha256;
  return (a.size_bytes ?? 0) === (b.size_bytes ?? 0);
}

function masReciente(a: string | undefined, b: string | undefined): string {
  if (!a) return b ?? "";
  if (!b) return a;
  return a >= b ? a : b;
}

/**
 * Fusiona el manifiesto leído del nodo con el de Drive. Misma ruta y mismo
 * contenido → «ambos»; mismo nombre con contenido distinto → «conflicto»;
 * presente en un solo lado → maggabox o drive; ausente en el nodo se conserva.
 */
export function fusionarManifiestos(
  nodo: ManifiestoCapa | null,
  drive: ManifiestoCapa | null,
): ManifiestoCapa | null {
  if (!nodo && !drive) return null;
  const porRuta = new Map<string, EntradaManifiesto>();
  for (const entrada of drive?.entradas ?? []) {
    porRuta.set(entrada.ruta_relativa, {
      ...entrada,
      origen: entrada.origen === "ausente" ? "ausente" : "drive",
    });
  }
  for (const entrada of nodo?.entradas ?? []) {
    const enDrive = porRuta.get(entrada.ruta_relativa);
    if (!enDrive) {
      porRuta.set(entrada.ruta_relativa, {
        ...entrada,
        origen: entrada.origen === "ausente" ? "ausente" : "maggabox",
      });
      continue;
    }
    porRuta.set(entrada.ruta_relativa, {
      ...entrada,
      drive_id: entrada.drive_id ?? enDrive.drive_id,
      origen: mismoContenido(entrada, enDrive) ? "ambos" : "conflicto",
      variacion: Math.max(entrada.variacion ?? 0, enDrive.variacion ?? 0),
      ausente_desde: entrada.ausente_desde ?? enDrive.ausente_desde ?? null,
    });
  }
  const base = nodo ?? drive;
  return {
    version: 1,
    capa_id: nodo?.capa_id ?? base?.capa_id ?? "",
    capa_nombre: nodo?.capa_nombre ?? base?.capa_nombre ?? "",
    actualizado: masReciente(nodo?.actualizado, drive?.actualizado),
    entradas: [...porRuta.values()].sort((a, b) => a.ruta_relativa.localeCompare(b.ruta_relativa)),
  };
}

/* ── Árbol categorías → proyectos → etapas → archivos ───────────────────── */

const NIVELES: NivelArbol[] = ["categoria", "proyecto", "etapa"];

function aArchivo(entrada: EntradaManifiesto): ArchivoCapa {
  return {
    nombre: entrada.nombre,
    ruta: entrada.ruta_relativa,
    origen: entrada.origen,
    insignia: insigniaDeOrigen(entrada.origen),
    driveId: entrada.drive_id ?? null,
    sha256: entrada.sha256 ?? "",
    sizeBytes: entrada.size_bytes ?? 0,
    mtime: entrada.mtime ?? "",
    tipo: entrada.tipo,
    ausenteDesde: entrada.ausente_desde ?? null,
  };
}

function ordenarArbol(nodos: NodoArbolCapa[]): void {
  nodos.sort((a, b) => {
    const esArchivoA = a.tipo === "archivo" ? 1 : 0;
    const esArchivoB = b.tipo === "archivo" ? 1 : 0;
    return esArchivoA - esArchivoB || a.nombre.localeCompare(b.nombre);
  });
  for (const nodo of nodos) ordenarArbol(nodo.hijos);
}

/** Construye el árbol desde las rutas relativas del manifiesto (niveles por segmento). */
export function construirArbol(manifiesto: ManifiestoCapa | null): NodoArbolCapa[] {
  const raiz: NodoArbolCapa[] = [];
  for (const entrada of manifiesto?.entradas ?? []) {
    if (entrada.tipo === "carpeta") continue;
    const partes = entrada.ruta_relativa.split("/").filter(Boolean);
    const carpetas = partes.slice(0, -1);
    let nivel = raiz;
    let acumulada = "";
    for (let i = 0; i < carpetas.length; i++) {
      acumulada = acumulada ? `${acumulada}/${carpetas[i]}` : carpetas[i];
      const tipo = NIVELES[Math.min(i, NIVELES.length - 1)];
      let nodo = nivel.find((n) => n.tipo === tipo && n.ruta === acumulada);
      if (!nodo) {
        nodo = { nombre: carpetas[i], ruta: acumulada, tipo, hijos: [] };
        nivel.push(nodo);
      }
      nivel = nodo.hijos;
    }
    const archivo = aArchivo(entrada);
    nivel.push({
      nombre: entrada.nombre || partes[partes.length - 1] || "(sin nombre)",
      ruta: entrada.ruta_relativa,
      tipo: "archivo",
      insignia: archivo.insignia,
      archivo,
      hijos: [],
    });
  }
  ordenarArbol(raiz);
  return raiz;
}

/** Cuenta los archivos reales del árbol (las carpetas no cuentan). */
export function contarArchivos(nodos: NodoArbolCapa[]): number {
  let total = 0;
  for (const nodo of nodos) {
    if (nodo.tipo === "archivo") total += 1;
    else total += contarArchivos(nodo.hijos);
  }
  return total;
}

/**
 * Compone el estado visible de una capa y su aviso honesto: nunca una lista
 * vacía fingiendo que no hay nada. Si falta el nodo o Drive, se dice cuál.
 */
export function combinarFuentes(capa: CapaCuenta, fuentes: FuentesCapa): EstadoCapa {
  const manifiesto = fusionarManifiestos(fuentes.nodo, fuentes.drive);
  const arbol = construirArbol(manifiesto);
  const totalArchivos = contarArchivos(arbol);
  const nodoEnLinea = fuentes.nodo !== null;
  const driveEnLinea = fuentes.drive !== null;

  let aviso: string | null = null;
  if (!manifiesto) {
    if (fuentes.nodoFueraDeLinea && fuentes.driveSinSesion) {
      aviso = `El nodo «${capa.nodo}» está fuera de línea y no hay sesión de Drive: todavía no se puede mostrar «${capa.nombre}».`;
    } else if (fuentes.nodoFueraDeLinea) {
      aviso = `El nodo «${capa.nodo}» está fuera de línea y Drive no tiene el manifiesto de «${capa.nombre}».`;
    } else if (fuentes.driveSinSesion) {
      aviso = `Sin sesión de Drive y el nodo «${capa.nodo}» no respondió para «${capa.nombre}».`;
    } else {
      aviso = `Todavía no hay manifiesto de «${capa.nombre}»: la sincronía aún no lo ha publicado.`;
    }
  } else if (totalArchivos === 0) {
    aviso = `La capa «${capa.nombre}» no tiene archivos todavía; el manifiesto está vacío.`;
  } else if (!nodoEnLinea) {
    aviso = `El nodo «${capa.nodo}» está fuera de línea: se muestra lo que hay en Drive.`;
  } else if (!driveEnLinea) {
    aviso = fuentes.driveSinSesion
      ? `Sin sesión de Drive: se muestra lo que hay en «${capa.nodo}».`
      : `Drive no tiene el manifiesto: se muestra lo que hay en «${capa.nodo}».`;
  }

  return { capa, manifiesto, arbol, totalArchivos, nodoEnLinea, driveEnLinea, aviso };
}

/* ── Cargadores de red: usan los transportes que YA existen ─────────────── */

function resultado(motivo: MotivoFuente, detalle?: string): ResultadoManifiesto {
  return { ok: false, manifiesto: null, motivo, detalle };
}

/** Lee manifiesto.json del nodo por el transporte de neurona/A1 registrado. */
export async function descargarManifiestoNodo(capa: CapaCuenta): Promise<ResultadoManifiesto> {
  try {
    const { transporteNeuronaRegistrado } = await import("@/lib/storage/backends");
    const { crearDriverNeurona } = await import("@/lib/storage/neurona-driver");
    const transporte = transporteNeuronaRegistrado(capa.nodo);
    if (!transporte) return resultado("sin-nodo");
    const driver = crearDriverNeurona(transporte, { privado: true });
    if (!(await driver.probar())) return resultado("sin-nodo");
    const leido = await driver.obtener(capa.rutaManifiesto);
    if (!leido.ok || !leido.bytes) return resultado("sin-manifiesto");
    const data: unknown = JSON.parse(new TextDecoder().decode(leido.bytes));
    if (!validarManifiesto(data)) return resultado("error", "El manifiesto del nodo no tiene el formato esperado.");
    return { ok: true, manifiesto: data, motivo: null };
  } catch (e) {
    return resultado("error", (e as Error)?.message ?? "No se pudo leer el nodo.");
  }
}

/** Lee manifiesto.json de la carpeta raíz de Drive con el token del usuario. */
export async function descargarManifiestoDrive(capa: CapaCuenta): Promise<ResultadoManifiesto> {
  if (!capa.driveFolderId) return resultado("sin-manifiesto");
  try {
    const { tokenVigente } = await import("@/lib/storage/carpetas-remotas");
    const token = await tokenVigente("google-drive");
    if (!token) return resultado("sin-sesion");
    const q = `'${capa.driveFolderId}' in parents and name='manifiesto.json' and trashed=false`;
    const url =
      "https://www.googleapis.com/drive/v3/files?q=" +
      encodeURIComponent(q) +
      "&fields=files(id,name)&pageSize=5&orderBy=modifiedTime desc";
    const lista = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
    if (lista.status === 401) return resultado("sesion-caducada");
    if (!lista.ok) return resultado("error", `Drive respondió ${lista.status}.`);
    const cuerpo = (await lista.json()) as { files?: { id?: string }[] };
    const id = cuerpo.files?.[0]?.id;
    if (!id) return resultado("sin-manifiesto");
    const archivo = await fetch(`https://www.googleapis.com/drive/v3/files/${id}?alt=media`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (archivo.status === 401) return resultado("sesion-caducada");
    if (!archivo.ok) return resultado("error", `Drive respondió ${archivo.status}.`);
    const data: unknown = await archivo.json();
    if (!validarManifiesto(data)) return resultado("error", "El manifiesto de Drive no tiene el formato esperado.");
    return { ok: true, manifiesto: data, motivo: null };
  } catch (e) {
    return resultado("error", (e as Error)?.message ?? "No se pudo leer Drive.");
  }
}

/** Carga el estado completo de una capa combinando nodo y Drive. Nunca lanza. */
export async function cargarEstadoCapa(capa: CapaCuenta): Promise<EstadoCapa> {
  const [nodo, drive] = await Promise.all([
    descargarManifiestoNodo(capa),
    descargarManifiestoDrive(capa),
  ]);
  return combinarFuentes(capa, {
    nodo: nodo.ok ? nodo.manifiesto : null,
    drive: drive.ok ? drive.manifiesto : null,
    nodoFueraDeLinea: !nodo.ok,
    driveSinSesion: !drive.ok && (drive.motivo === "sin-sesion" || drive.motivo === "sesion-caducada"),
  });
}

/** Carga el registro de capas de la cuenta (con la semilla si aún no existe). */
export async function cargarRegistroCapas(): Promise<CapaCuenta[]> {
  try {
    const { currentUserRef, getEntityState } = await import("@/lib/sync/entity-state");
    const ref = await currentUserRef();
    if (!ref) return [SEMILLA_PRODUCCION_STARSEED];
    const fila = await getEntityState<unknown>(ref, CLAVE_REGISTRO_CAPAS);
    return normalizarCapas(fila?.value ?? null);
  } catch {
    return [SEMILLA_PRODUCCION_STARSEED];
  }
}

/** Guarda SOLO los punteros del registro en entity_state; true si la nube lo aceptó. */
export async function guardarRegistroCapas(capas: CapaCuenta[]): Promise<boolean> {
  try {
    const { currentUserRef, setEntityState } = await import("@/lib/sync/entity-state");
    const ref = await currentUserRef();
    if (!ref) return false;
    const fila = await setEntityState(ref, CLAVE_REGISTRO_CAPAS, { capas });
    return fila !== null;
  } catch {
    return false;
  }
}

/** Descarga un archivo de la capa desde el nodo (ruta relativa al manifiesto). */
export async function descargarArchivoNodo(
  capa: CapaCuenta,
  rutaRelativa: string,
): Promise<{ ok: boolean; bytes?: Uint8Array; error?: string }> {
  try {
    const { transporteNeuronaRegistrado } = await import("@/lib/storage/backends");
    const { crearDriverNeurona } = await import("@/lib/storage/neurona-driver");
    const transporte = transporteNeuronaRegistrado(capa.nodo);
    if (!transporte) return { ok: false, error: `El nodo «${capa.nodo}» no tiene canal vivo.` };
    const driver = crearDriverNeurona(transporte, { privado: true });
    const leido = await driver.obtener(`${capa.ruta}/${rutaRelativa}`);
    if (!leido.ok || !leido.bytes) {
      return { ok: false, error: leido.error ?? "El nodo no sirvió el archivo." };
    }
    return { ok: true, bytes: leido.bytes };
  } catch (e) {
    return { ok: false, error: (e as Error)?.message ?? "No se pudo descargar del nodo." };
  }
}
