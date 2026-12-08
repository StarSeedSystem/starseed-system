// src/lib/library/capas-cuenta.ts
// Capas de mi cuenta (BIB1201Bd). Lógica PURA: el I/O (entity_state, Maggabox,
// Drive) vive en el panel. Regla del área: el contenido es una entidad única;
// aquí solo viajan punteros y metadatos, nunca contenido privado.

export const CLAVE_ENTITY_STATE = "library-capas";
export const VERSION_REGISTRO = 1;

export type EstadoCapa = "activa" | "propuesta" | "pausada";
export type OrigenEntrada = "maggabox" | "drive" | "ambos" | "conflicto" | "ausente";
export type Insignia = "Maggabox" | "Drive" | "en ambos" | "difiere" | "fuera de línea";
export type TonoEstado = "ok" | "aviso" | "error";

export interface CapaCuentaPuntero {
  id: string; nombre: string; nodo: string; rutaRelativa: string;
  driveFolderId: string | null; canal: string | null; estado: EstadoCapa; actualizado?: string;
}
export interface RegistroCapas { version: number; capas: CapaCuentaPuntero[] }
export interface EntradaManifiesto {
  nombre: string; rutaRelativa: string; driveId: string | null; sha256: string;
  sizeBytes: number; mtime: string; origen: OrigenEntrada;
  tipo: "archivo" | "carpeta" | "pesado_indice"; variacion?: number; ausenteDesde?: string | null;
}
export interface ManifiestoCapa {
  version: number; capaId: string; capaNombre: string; actualizado: string; entradas: EntradaManifiesto[];
}
export interface NodoArbol {
  nombre: string; ruta: string; tipo: "carpeta" | "archivo"; hijos: NodoArbol[]; entrada?: EntradaManifiesto;
}
export type ResultadoManifiesto = { ok: true; manifiesto: ManifiestoCapa } | { ok: false; error: string };
export interface EstadoCapaVista { mensaje: string; tono: TonoEstado }

/** Semilla de la cuenta: Producción StarSeed. Solo el puntero, nada de contenido. */
export const SEMILLA_CAPAS: CapaCuentaPuntero[] = [
  {
    id: "produccion-starseed", nombre: "Producción StarSeed", nodo: "maggabox",
    rutaRelativa: "capas_privadas/maggasukha/produccion-starseed",
    driveFolderId: "1VdO_wGAMjJM4bGoIRIF_WovlZyYMuwqY",
    canal: "Producción audiovisual · diseño", estado: "activa",
  },
];

const ORIGENES: OrigenEntrada[] = ["maggabox", "drive", "ambos", "conflicto", "ausente"];
const TIPOS: EntradaManifiesto["tipo"][] = ["archivo", "carpeta", "pesado_indice"];
const esObjeto = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const texto = (v: unknown): string => (typeof v === "string" ? v.trim() : "");
const numero = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) ? v : undefined);

/** Normaliza un puntero y DESCARTA cualquier campo de contenido: a Supabase solo van punteros. */
export function normalizarPuntero(crudo: unknown): CapaCuentaPuntero | null {
  if (!esObjeto(crudo)) return null;
  const id = texto(crudo.id), nombre = texto(crudo.nombre);
  const rutaRelativa = texto(crudo.rutaRelativa) || texto(crudo.maggabox_ruta);
  if (!id || !nombre || !rutaRelativa) return null;
  const nodo = texto(crudo.nodo) || "maggabox";
  const estado = (["activa", "propuesta", "pausada"] as const).includes(crudo.estado as EstadoCapa)
    ? (crudo.estado as EstadoCapa) : "propuesta";
  return {
    id, nombre, nodo, rutaRelativa,
    driveFolderId: texto(crudo.driveFolderId) || texto(crudo.drive_id_raiz) || null,
    canal: texto(crudo.canal) || texto(crudo.canal_metagenesis) || null,
    estado, actualizado: texto(crudo.actualizado) || undefined,
  };
}

/** La semilla nunca desaparece; lo guardado por la cuenta la completa o actualiza. */
export function fusionarConSemilla(capas: CapaCuentaPuntero[]): CapaCuentaPuntero[] {
  const mapa = new Map<string, CapaCuentaPuntero>();
  for (const capa of SEMILLA_CAPAS) mapa.set(capa.id, capa);
  for (const cruda of capas) {
    const capa = normalizarPuntero(cruda);
    if (capa) mapa.set(capa.id, { ...(mapa.get(capa.id) ?? {}), ...capa } as CapaCuentaPuntero);
  }
  return [...mapa.values()];
}

export function normalizarRegistro(crudo: unknown): RegistroCapas {
  const lista = Array.isArray(crudo) ? crudo : esObjeto(crudo) && Array.isArray(crudo.capas) ? crudo.capas : [];
  const capas = lista.map(normalizarPuntero).filter((c): c is CapaCuentaPuntero => c !== null);
  return { version: VERSION_REGISTRO, capas: fusionarConSemilla(capas) };
}

export function serializarRegistro(capas: CapaCuentaPuntero[]): RegistroCapas {
  const limpias = capas.map(normalizarPuntero).filter((c): c is CapaCuentaPuntero => c !== null);
  return { version: VERSION_REGISTRO, capas: fusionarConSemilla(limpias) };
}

export function normalizarEntrada(crudo: unknown): EntradaManifiesto | null {
  if (!esObjeto(crudo)) return null;
  const nombre = texto(crudo.nombre);
  const rutaRelativa = texto(crudo.rutaRelativa) || texto(crudo.ruta_relativa);
  if (!nombre || !rutaRelativa) return null;
  const origen = ORIGENES.includes(crudo.origen as OrigenEntrada) ? (crudo.origen as OrigenEntrada) : "maggabox";
  const tipo = TIPOS.includes(crudo.tipo as EntradaManifiesto["tipo"]) ? (crudo.tipo as EntradaManifiesto["tipo"]) : "archivo";
  return {
    nombre, rutaRelativa,
    driveId: texto(crudo.driveId) || texto(crudo.drive_id) || null,
    sha256: texto(crudo.sha256),
    sizeBytes: numero(crudo.sizeBytes) ?? numero(crudo.size_bytes) ?? 0,
    mtime: texto(crudo.mtime), origen, tipo,
    variacion: numero(crudo.variacion),
    ausenteDesde: texto(crudo.ausenteDesde) || texto(crudo.ausente_desde) || null,
  };
}

export function validarManifiesto(crudo: unknown): crudo is ManifiestoCapa {
  if (!esObjeto(crudo) || !Array.isArray(crudo.entradas)) return false;
  const capaId = texto(crudo.capaId) || texto(crudo.capa_id);
  const capaNombre = texto(crudo.capaNombre) || texto(crudo.capa_nombre);
  return numero(crudo.version) !== undefined && capaId !== "" && capaNombre !== ""
    && crudo.entradas.every((e) => normalizarEntrada(e) !== null);
}

export function parsearManifiesto(json: string): ResultadoManifiesto {
  try {
    const crudo = JSON.parse(json) as unknown;
    if (!validarManifiesto(crudo)) return { ok: false, error: "El manifiesto de la capa no tiene la forma esperada." };
    const plano = crudo as unknown as Record<string, unknown>;
    const entradas = crudo.entradas.map(normalizarEntrada).filter((e): e is EntradaManifiesto => e !== null);
    const manifiesto: ManifiestoCapa = {
      version: numero(crudo.version) ?? VERSION_REGISTRO,
      capaId: texto(plano.capaId) || texto(plano.capa_id),
      capaNombre: texto(plano.capaNombre) || texto(plano.capa_nombre),
      actualizado: texto(crudo.actualizado),
      entradas,
    };
    return { ok: true, manifiesto };
  } catch (e) {
    return { ok: false, error: `No se pudo leer el manifiesto: ${(e as Error)?.message ?? "JSON inválido"}` };
  }
}

/** Fusión honesta: mismo contenido → «en ambos»; distinto → «difiere»; solo en uno → su origen. */
export function fusionarEntradas(nodo: EntradaManifiesto[], drive: EntradaManifiesto[]): EntradaManifiesto[] {
  const porRuta = new Map<string, { nodo?: EntradaManifiesto; drive?: EntradaManifiesto }>();
  for (const e of nodo) porRuta.set(e.rutaRelativa, { ...(porRuta.get(e.rutaRelativa) ?? {}), nodo: e });
  for (const e of drive) porRuta.set(e.rutaRelativa, { ...(porRuta.get(e.rutaRelativa) ?? {}), drive: e });
  const salida: EntradaManifiesto[] = [];
  for (const par of porRuta.values()) {
    if (par.nodo && par.drive) {
      const iguales = par.nodo.sha256 && par.drive.sha256
        ? par.nodo.sha256 === par.drive.sha256
        : par.nodo.sizeBytes === par.drive.sizeBytes;
      salida.push({ ...par.nodo, driveId: par.nodo.driveId ?? par.drive.driveId, origen: iguales ? "ambos" : "conflicto" });
    } else if (par.nodo) {
      salida.push(par.nodo.origen === "ausente" ? par.nodo : { ...par.nodo, origen: "maggabox" });
    } else if (par.drive) {
      salida.push({ ...par.drive, origen: "drive" });
    }
  }
  return salida.sort((a, b) => a.rutaRelativa.localeCompare(b.rutaRelativa));
}

export function insigniaDeEntrada(entrada: EntradaManifiesto, opciones: { nodoEnLinea?: boolean } = {}): Insignia {
  const nodo = opciones.nodoEnLinea ?? true;
  if (entrada.origen === "conflicto") return "difiere";
  if (entrada.origen === "ausente") return "fuera de línea";
  if (entrada.origen === "maggabox") return nodo ? "Maggabox" : "fuera de línea";
  if (entrada.origen === "ambos") return nodo ? "en ambos" : "Drive";
  return "Drive";
}

/** Árbol categorías → proyectos → etapas → archivos a partir de las rutas del manifiesto. */
export function construirArbol(
  entradas: EntradaManifiesto[],
  opciones: { baseRuta?: string; nombreRaiz?: string } = {},
): NodoArbol {
  const base = (opciones.baseRuta ?? "").replace(/^\/+|\/+$/g, "");
  const raiz: NodoArbol = { nombre: opciones.nombreRaiz ?? "Capa", ruta: "", tipo: "carpeta", hijos: [] };
  for (const entrada of entradas) {
    let ruta = entrada.rutaRelativa.replace(/^\/+/, "");
    if (base && ruta === base) continue;
    if (base && ruta.startsWith(`${base}/`)) ruta = ruta.slice(base.length + 1);
    const partes = ruta.split("/").filter(Boolean);
    if (!partes.length) continue;
    let actual = raiz;
    partes.forEach((nombre, i) => {
      const esArchivo = i === partes.length - 1;
      const rutaNodo = [actual.ruta, nombre].filter(Boolean).join("/");
      let hijo = actual.hijos.find((h) => h.nombre === nombre && h.tipo === (esArchivo ? "archivo" : "carpeta"));
      if (!hijo) {
        hijo = { nombre, ruta: rutaNodo, tipo: esArchivo ? "archivo" : "carpeta", hijos: [], ...(esArchivo ? { entrada } : {}) };
        actual.hijos.push(hijo);
      } else if (esArchivo) hijo.entrada = entrada;
      actual = hijo;
    });
  }
  ordenarArbol(raiz);
  return raiz;
}

function ordenarArbol(nodo: NodoArbol): void {
  nodo.hijos.sort((a, b) => (a.tipo !== b.tipo ? (a.tipo === "carpeta" ? -1 : 1) : a.nombre.localeCompare(b.nombre)));
  for (const hijo of nodo.hijos) if (hijo.tipo === "carpeta") ordenarArbol(hijo);
}

export function contarArchivos(nodo: NodoArbol): number {
  return nodo.hijos.reduce((total, h) => total + (h.tipo === "archivo" ? 1 : contarArchivos(h)), 0);
}

/** Estado honesto: nunca una lista vacía fingiendo que no hay nada. */
export function estadoCapa(estado: { nodoEnLinea: boolean; driveConectado: boolean; totalEntradas: number }): EstadoCapaVista {
  if (!estado.nodoEnLinea && !estado.driveConectado) {
    return { mensaje: "Sin Maggabox ni sesión de Drive: la capa no se puede leer ahora mismo.", tono: "error" };
  }
  if (!estado.nodoEnLinea) return { mensaje: "Maggabox fuera de línea: se muestra lo que hay en Drive.", tono: "aviso" };
  if (!estado.driveConectado) return { mensaje: "Sin sesión de Drive: se muestra lo que hay en Maggabox.", tono: "aviso" };
  if (estado.totalEntradas === 0) return { mensaje: "La capa todavía no tiene archivos sincronizados.", tono: "aviso" };
  const plural = estado.totalEntradas === 1 ? "" : "s";
  return { mensaje: `${estado.totalEntradas} archivo${plural} desde Maggabox y Drive.`, tono: "ok" };
}
