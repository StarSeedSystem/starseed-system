// src/lib/library/capas-cuenta.ts
// «Capas de mi cuenta» (BIB1201B): registro por cuenta y árbol vivo de cada capa.
//
// Regla de la casa: en Supabase SOLO van punteros (id, nombre, nodo, ruta relativa,
// carpeta raíz de Drive y canal). El árbol y los archivos se leen en vivo del nodo
// (Maggabox) por el transporte que ya existe —`/api/mando/canal-preview`— o, si el
// nodo no está en línea, de Drive con el token del usuario (`carpetas-remotas.ts`).
// El manifiesto lo escribe BIB1201C (`scripts/puente/capas_cuenta.py`): versionado,
// con `entradas` y `ruta_relativa = categoría/proyecto/etapa/archivo`.
//
// La lógica pura (registro, normalización, fusión e insignias) no toca red ni disco;
// las funciones de cableado usan `import()` diferido para que las pruebas no carguen
// el cliente de Supabase ni los drivers del navegador.

export const LIBRARY_CAPAS_KEY = "library-capas";
export const CAPA_PRODUCCION_STARSEED_ID = "produccion-starseed";

export type OrigenPuntero = "semilla" | "publicada";

/** Puntero de una capa: lo único que se guarda en `entity_state`. Nada privado. */
export interface PunteroCapa {
  id: string;
  nombre: string;
  /** Nodo que la administra (p. ej. «maggabox»). */
  nodo: string;
  /** Ruta relativa dentro del nodo (nunca absoluta). */
  ruta: string;
  /** Id de la carpeta raíz en Drive, si la capa está replicada. */
  driveCarpetaId?: string;
  /** Canal de MetaGenesis que la administra. */
  canal?: string;
  origen: OrigenPuntero;
  actualizado?: string;
}

/** Registro por cuenta: la semilla «Producción StarSeed» más las capas publicadas. */
export interface RegistroCapas {
  version: number;
  actualizado: string;
  capas: PunteroCapa[];
}

/** Semilla de la capa de Producción StarSeed (arquitectura BIB1201 §3 BIB1201B). */
export const PUNTERO_PRODUCCION_STARSEED: PunteroCapa = {
  id: CAPA_PRODUCCION_STARSEED_ID,
  nombre: "Producción StarSeed",
  nodo: "maggabox",
  ruta: "capas_privadas/maggasukha/produccion-starseed",
  driveCarpetaId: "1VdO_wGAMjJM4bGoIRIF_WovlZyYMuwqY",
  canal: "Producción audiovisual · diseño",
  origen: "semilla",
};

function texto(valor: unknown): string | undefined {
  return typeof valor === "string" && valor.trim() !== "" ? valor.trim() : undefined;
}

function textoPrimero(crudo: Record<string, unknown>, claves: string[]): string | undefined {
  for (const clave of claves) {
    const valor = texto(crudo[clave]);
    if (valor) return valor;
  }
  return undefined;
}

/** Normaliza un puntero tolerando campos viejos o incompletos. null si no sirve. */
export function normalizarPuntero(raw: unknown): PunteroCapa | null {
  if (!raw || typeof raw !== "object") return null;
  const crudo = raw as Record<string, unknown>;
  const id = texto(crudo.id);
  const nombre = texto(crudo.nombre);
  const ruta = textoPrimero(crudo, ["ruta", "maggabox_ruta", "rutaMaggabox"]);
  if (!id || !nombre || !ruta) return null;
  return {
    id,
    nombre,
    ruta,
    nodo: texto(crudo.nodo) ?? "maggabox",
    driveCarpetaId: textoPrimero(crudo, ["driveCarpetaId", "drive_id_raiz", "driveRutaId"]),
    canal: textoPrimero(crudo, ["canal", "canal_metagenesis"]),
    origen: crudo.origen === "semilla" ? "semilla" : "publicada",
    actualizado: texto(crudo.actualizado),
  };
}

/** Registro recién sembrado: solo la capa de Producción StarSeed. */
export function registroSemilla(ahora: string = new Date().toISOString()): RegistroCapas {
  return {
    version: 1,
    actualizado: ahora,
    capas: [{ ...PUNTERO_PRODUCCION_STARSEED, actualizado: ahora }],
  };
}

/**
 * Normaliza el registro guardado en `entity_state`. La semilla SIEMPRE está
 * presente (no se puede perder por un guardado vacío) y las capas publicadas
 * la sobrescriben por id. Cualquier puntero inválido se descarta.
 */
export function normalizarRegistro(raw: unknown, ahora: string = new Date().toISOString()): RegistroCapas {
  const semilla = registroSemilla(ahora);
  if (!raw || typeof raw !== "object") return semilla;
  const crudo = raw as Record<string, unknown>;
  const lista = Array.isArray(crudo.capas) ? crudo.capas : [];
  const porId = new Map<string, PunteroCapa>();
  for (const capa of semilla.capas) porId.set(capa.id, capa);
  for (const candidata of lista) {
    const capa = normalizarPuntero(candidata);
    if (capa) porId.set(capa.id, capa);
  }
  return {
    version: 1,
    actualizado: texto(crudo.actualizado) ?? ahora,
    capas: [...porId.values()],
  };
}

/* ───────────────────────── Manifiesto de una capa ───────────────────────── */

export type OrigenEntrada = "maggabox" | "drive" | "ambos" | "conflicto" | "ausente";

/** Una entrada del `manifiesto.json` que escribe BIB1201C. */
export interface EntradaManifiesto {
  nombre: string;
  /** `categoría/proyecto/etapa/archivo` relativa a la raíz de la capa. */
  rutaRelativa: string;
  categoria: string;
  proyecto: string;
  etapa: string;
  driveId: string | null;
  sha256: string;
  sizeBytes: number;
  mtime: string;
  origen: OrigenEntrada;
  tipo: "archivo" | "carpeta" | "pesado_indice";
  variacion: number;
  ausenteDesde: string | null;
}

export interface ManifiestoCapa {
  version: number;
  capaId: string | null;
  capaNombre: string | null;
  actualizado: string | null;
  entradas: EntradaManifiesto[];
}

function numero(valor: unknown): number {
  const n = typeof valor === "number" ? valor : Number(valor);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function entero(valor: unknown): number {
  const n = Math.trunc(numero(valor));
  return n > 0 ? n : 0;
}

function origenEntrada(valor: unknown, porDefecto: OrigenEntrada): OrigenEntrada {
  return valor === "maggabox" || valor === "drive" || valor === "ambos"
    || valor === "conflicto" || valor === "ausente"
    ? valor
    : porDefecto;
}

function tipoEntrada(valor: unknown): "archivo" | "carpeta" | "pesado_indice" {
  return valor === "carpeta" || valor === "pesado_indice" ? valor : "archivo";
}

/** Reparte una ruta relativa en categoría → proyecto → etapa → archivo. */
function partirRuta(
  ruta: string,
  nombre: string,
): { categoria: string; proyecto: string; etapa: string; archivo: string } {
  const partes = ruta.split("/").map((p) => p.trim()).filter(Boolean);
  const categoria = partes[0] ?? "General";
  const proyecto = partes[1] ?? "General";
  const etapa = partes[2] ?? "Raíz";
  const archivo = partes.slice(3).join("/") || nombre || partes[partes.length - 1] || "archivo";
  return { categoria, proyecto, etapa, archivo };
}

function normalizarEntrada(raw: unknown, origenPorDefecto: OrigenEntrada): EntradaManifiesto | null {
  if (!raw || typeof raw !== "object") return null;
  const crudo = raw as Record<string, unknown>;
  const nombre = textoPrimero(crudo, ["nombre", "name"]);
  const rutaRelativa = textoPrimero(crudo, ["rutaRelativa", "ruta_relativa", "ruta"]);
  if (!rutaRelativa && !nombre) return null;
  const ruta = rutaRelativa ?? nombre ?? "";
  const partes = partirRuta(ruta, nombre ?? "");
  return {
    nombre: nombre ?? partes.archivo,
    rutaRelativa: ruta,
    categoria: texto(crudo.categoria) ?? partes.categoria,
    proyecto: texto(crudo.proyecto) ?? partes.proyecto,
    etapa: texto(crudo.etapa) ?? partes.etapa,
    driveId: textoPrimero(crudo, ["driveId", "drive_id"]) ?? null,
    sha256: textoPrimero(crudo, ["sha256", "sha"]) ?? "",
    sizeBytes: numero(crudo.sizeBytes ?? crudo.size_bytes ?? crudo.tamano ?? crudo.bytes),
    mtime: textoPrimero(crudo, ["mtime", "modified"]) ?? "",
    origen: origenEntrada(crudo.origen, origenPorDefecto),
    tipo: tipoEntrada(crudo.tipo),
    variacion: entero(crudo.variacion),
    ausenteDesde: textoPrimero(crudo, ["ausenteDesde", "ausente_desde"]) ?? null,
  };
}

/** Acepta también el árbol estructurado (categorías → proyectos → etapas → archivos). */
function aplanarCategorias(categorias: unknown, origenPorDefecto: OrigenEntrada): EntradaManifiesto[] {
  if (!Array.isArray(categorias)) return [];
  const salida: EntradaManifiesto[] = [];
  for (const catCrudo of categorias) {
    if (!catCrudo || typeof catCrudo !== "object") continue;
    const cat = catCrudo as Record<string, unknown>;
    const catNombre = texto(cat.nombre) ?? texto(cat.id) ?? "General";
    const proyectos = Array.isArray(cat.proyectos) ? cat.proyectos : [];
    for (const proyCrudo of proyectos) {
      if (!proyCrudo || typeof proyCrudo !== "object") continue;
      const proy = proyCrudo as Record<string, unknown>;
      const proyNombre = texto(proy.nombre) ?? texto(proy.id) ?? "General";
      const etapas = Array.isArray(proy.etapas) ? proy.etapas : [];
      for (const etapaCrudo of etapas) {
        if (!etapaCrudo || typeof etapaCrudo !== "object") continue;
        const etapa = etapaCrudo as Record<string, unknown>;
        const etapaNombre = texto(etapa.nombre) ?? texto(etapa.id) ?? "Raíz";
        const archivos = Array.isArray(etapa.archivos) ? etapa.archivos : [];
        for (const archCrudo of archivos) {
          if (!archCrudo || typeof archCrudo !== "object") continue;
          const arch = archCrudo as Record<string, unknown>;
          const nombre = textoPrimero(arch, ["nombre", "name"]) ?? "archivo";
          const ruta = textoPrimero(arch, ["rutaRelativa", "ruta_relativa", "ruta"])
            ?? `${catNombre}/${proyNombre}/${etapaNombre}/${nombre}`;
          const entrada = normalizarEntrada(
            { ...arch, nombre, ruta, categoria: catNombre, proyecto: proyNombre, etapa: etapaNombre },
            origenPorDefecto,
          );
          if (entrada) salida.push(entrada);
        }
      }
    }
  }
  return salida;
}

/** ¿El objeto tiene forma de manifiesto de capa? (aunque venga vacío). */
export function validarManifiesto(data: unknown): boolean {
  if (Array.isArray(data)) return true;
  if (!data || typeof data !== "object") return false;
  const crudo = data as Record<string, unknown>;
  return Array.isArray(crudo.entradas) || Array.isArray(crudo.categorias) || Array.isArray(crudo.archivos);
}

/** Normaliza un `manifiesto.json`; null si no es un manifiesto reconocible. */
export function normalizarManifiesto(
  raw: unknown,
  origenPorDefecto: OrigenEntrada = "maggabox",
): ManifiestoCapa | null {
  if (Array.isArray(raw)) {
    return {
      version: 1,
      capaId: null,
      capaNombre: null,
      actualizado: null,
      entradas: raw
        .map((e) => normalizarEntrada(e, origenPorDefecto))
        .filter((e): e is EntradaManifiesto => e !== null),
    };
  }
  if (!raw || typeof raw !== "object") return null;
  const crudo = raw as Record<string, unknown>;
  let entradas: EntradaManifiesto[];
  if (Array.isArray(crudo.entradas)) {
    entradas = crudo.entradas
      .map((e) => normalizarEntrada(e, origenPorDefecto))
      .filter((e): e is EntradaManifiesto => e !== null);
  } else if (Array.isArray(crudo.categorias)) {
    entradas = aplanarCategorias(crudo.categorias, origenPorDefecto);
  } else if (Array.isArray(crudo.archivos)) {
    entradas = crudo.archivos
      .map((e) => normalizarEntrada(e, origenPorDefecto))
      .filter((e): e is EntradaManifiesto => e !== null);
  } else {
    return null;
  }
  return {
    version: entero(crudo.version) || 1,
    capaId: textoPrimero(crudo, ["capaId", "capa_id"]) ?? null,
    capaNombre: textoPrimero(crudo, ["capaNombre", "capa_nombre"]) ?? null,
    actualizado: texto(crudo.actualizado) ?? null,
    entradas,
  };
}

/* ───────────────────────────── Árbol fusionado ───────────────────────────── */

export type InsigniaArchivo = "maggabox" | "drive" | "ambos" | "difiere" | "fuera-linea";

/** Rótulos visibles de las insignias por archivo. */
export const ETIQUETA_INSIGNIA: Record<InsigniaArchivo, string> = {
  maggabox: "Maggabox",
  drive: "Drive",
  ambos: "En ambos",
  difiere: "Difiere",
  "fuera-linea": "Fuera de línea",
};

export interface ArchivoArbol {
  nombre: string;
  rutaRelativa: string;
  insignia: InsigniaArchivo;
  driveId: string | null;
  sha256: string;
  sizeBytes: number;
  mtime: string;
  origen: OrigenEntrada;
  tipo: "archivo" | "carpeta" | "pesado_indice";
}

export interface EtapaArbol {
  nombre: string;
  archivos: ArchivoArbol[];
}

export interface ProyectoArbol {
  nombre: string;
  etapas: EtapaArbol[];
}

export interface CategoriaArbol {
  nombre: string;
  proyectos: ProyectoArbol[];
}

export type MotivoSinFuente = "sin-nodo" | "sin-cuenta" | "sesion-caducada" | "error" | "sin-manifiesto";

/** Lo que devuelve una fuente (nodo o Drive) al intentar leer el manifiesto. */
export interface LecturaFuente {
  manifiesto: unknown | null;
  motivo?: MotivoSinFuente;
  detalle?: string;
}

/** Fuentes inyectables: las pruebas las simulan sin tocar red ni disco. */
export interface FuentesCapa {
  leerNodo(capa: PunteroCapa): Promise<LecturaFuente>;
  leerDrive(capa: PunteroCapa): Promise<LecturaFuente>;
}

export interface OpcionesFusion {
  capaId?: string | null;
  capaNombre?: string | null;
  nodoEnLinea?: boolean;
  motivoNodo?: MotivoSinFuente;
  motivoDrive?: MotivoSinFuente;
}

export interface ResultadoArbol {
  capaId: string | null;
  capaNombre: string | null;
  origen: "nodo" | "drive" | "ambos" | "ninguno";
  version: number | null;
  actualizado: string | null;
  categorias: CategoriaArbol[];
  avisos: string[];
  vacio: boolean;
  totalArchivos: number;
}

/** Insignia de un archivo según dónde está y si las dos copias coinciden. */
export function calcularInsignia(
  nodo: EntradaManifiesto | null,
  drive: EntradaManifiesto | null,
  nodoEnLinea: boolean,
): InsigniaArchivo {
  if (nodo && drive) {
    if (nodo.origen === "conflicto" || drive.origen === "conflicto") return "difiere";
    if (nodo.sha256 && drive.sha256 && nodo.sha256 !== drive.sha256) return "difiere";
    if (nodo.sizeBytes > 0 && drive.sizeBytes > 0 && nodo.sizeBytes !== drive.sizeBytes) return "difiere";
    return "ambos";
  }
  const unica = nodo ?? drive;
  if (!unica) return "fuera-linea";
  if (unica.origen === "ambos") return "ambos";
  if (unica.origen === "conflicto") return "difiere";
  if (unica.origen === "ausente") return "fuera-linea";
  if (unica.origen === "drive") return "drive";
  if (unica.origen === "maggabox") return nodoEnLinea ? "maggabox" : "fuera-linea";
  return nodo ? (nodoEnLinea ? "maggabox" : "fuera-linea") : "drive";
}

function avisoNodo(motivo?: MotivoSinFuente): string {
  if (motivo === "sin-nodo") return "El nodo Maggabox está fuera de línea; se muestra lo que hay en Drive.";
  if (motivo === "sin-manifiesto") return "El nodo está en línea, pero aún no ha publicado el manifiesto de esta capa.";
  return "No se pudo leer el manifiesto del nodo; se muestra lo que hay en Drive.";
}

function avisoDrive(motivo?: MotivoSinFuente): string {
  if (motivo === "sin-cuenta") return "No hay una cuenta de Drive conectada; se muestra lo que hay en el nodo.";
  if (motivo === "sesion-caducada") return "La sesión de Drive caducó; vuelve a conectar tu cuenta para ver los archivos de Drive.";
  if (motivo === "sin-manifiesto") return "Drive aún no tiene el manifiesto de esta capa; se muestra lo que hay en el nodo.";
  return "No se pudo leer el manifiesto de Drive; se muestra lo que hay en el nodo.";
}

interface FusionEntrada {
  nodo: EntradaManifiesto | null;
  drive: EntradaManifiesto | null;
}

/**
 * Fusiona los manifiestos del nodo y de Drive en el árbol
 * categorías → proyectos → etapas → archivos, con su insignia.
 * Función pura: recibe manifiestos ya normalizados (o null).
 */
export function fusionarArboles(
  nodo: ManifiestoCapa | null,
  drive: ManifiestoCapa | null,
  opciones: OpcionesFusion = {},
): ResultadoArbol {
  const nodoEnLinea = opciones.nodoEnLinea ?? nodo !== null;
  const fusion = new Map<string, FusionEntrada>();

  const registrar = (entradas: EntradaManifiesto[], lado: "nodo" | "drive"): void => {
    for (const entrada of entradas) {
      const clave = entrada.rutaRelativa || entrada.nombre;
      const previa = fusion.get(clave) ?? { nodo: null, drive: null };
      previa[lado] = entrada;
      fusion.set(clave, previa);
    }
  };
  if (nodo) registrar(nodo.entradas, "nodo");
  if (drive) registrar(drive.entradas, "drive");

  const categorias = new Map<string, Map<string, Map<string, ArchivoArbol[]>>>();
  for (const { nodo: enNodo, drive: enDrive } of fusion.values()) {
    const base = enNodo ?? enDrive;
    if (!base) continue;
    const archivo: ArchivoArbol = {
      nombre: base.nombre,
      rutaRelativa: base.rutaRelativa,
      insignia: calcularInsignia(enNodo, enDrive, nodoEnLinea),
      driveId: enDrive?.driveId ?? enNodo?.driveId ?? null,
      sha256: enNodo?.sha256 || enDrive?.sha256 || "",
      sizeBytes: enNodo?.sizeBytes || enDrive?.sizeBytes || 0,
      mtime: enNodo?.mtime || enDrive?.mtime || "",
      origen: enNodo?.origen ?? enDrive?.origen ?? "maggabox",
      tipo: enNodo?.tipo ?? enDrive?.tipo ?? "archivo",
    };
    let proyectos = categorias.get(base.categoria);
    if (!proyectos) {
      proyectos = new Map();
      categorias.set(base.categoria, proyectos);
    }
    let etapas = proyectos.get(base.proyecto);
    if (!etapas) {
      etapas = new Map();
      proyectos.set(base.proyecto, etapas);
    }
    let archivos = etapas.get(base.etapa);
    if (!archivos) {
      archivos = [];
      etapas.set(base.etapa, archivos);
    }
    archivos.push(archivo);
  }

  const arbol: CategoriaArbol[] = [...categorias].map(([nombreCategoria, proyectos]) => ({
    nombre: nombreCategoria,
    proyectos: [...proyectos].map(([nombreProyecto, etapas]) => ({
      nombre: nombreProyecto,
      etapas: [...etapas].map(([nombreEtapa, archivos]) => ({ nombre: nombreEtapa, archivos })),
    })),
  }));

  const totalArchivos = fusion.size;
  const avisos: string[] = [];
  if (!nodo) avisos.push(avisoNodo(opciones.motivoNodo));
  if (!drive) avisos.push(avisoDrive(opciones.motivoDrive));
  if (!nodo && !drive) {
    avisos.push("No hay ninguna fuente disponible para esta capa: ni el nodo ni Drive responden.");
  } else if (totalArchivos === 0) {
    avisos.push("La capa todavía no tiene archivos sincronizados.");
  }

  const baseManifiesto = nodo ?? drive;
  return {
    capaId: opciones.capaId ?? baseManifiesto?.capaId ?? null,
    capaNombre: opciones.capaNombre ?? baseManifiesto?.capaNombre ?? null,
    origen: nodo && drive ? "ambos" : nodo ? "nodo" : drive ? "drive" : "ninguno",
    version: baseManifiesto?.version ?? null,
    actualizado: nodo?.actualizado ?? drive?.actualizado ?? null,
    categorias: arbol,
    avisos: [...new Set(avisos)],
    vacio: totalArchivos === 0,
    totalArchivos,
  };
}

/* ───────────────────────────── Cableado (red) ───────────────────────────── */

async function leerFuenteSegura(
  leer: (capa: PunteroCapa) => Promise<LecturaFuente>,
  capa: PunteroCapa,
): Promise<LecturaFuente> {
  try {
    const lectura = await leer(capa);
    if (!lectura || typeof lectura !== "object") return { manifiesto: null, motivo: "error" };
    return lectura;
  } catch (e) {
    return { manifiesto: null, motivo: "error", detalle: (e as Error)?.message };
  }
}

/** Lee el árbol de una capa: primero el nodo, y si no responde, Drive. */
export async function cargarArbolCapa(
  capa: PunteroCapa,
  fuentes: FuentesCapa,
  opciones: { nodoEnLinea?: boolean } = {},
): Promise<ResultadoArbol> {
  const [lecturaNodo, lecturaDrive] = await Promise.all([
    leerFuenteSegura(fuentes.leerNodo, capa),
    leerFuenteSegura(fuentes.leerDrive, capa),
  ]);
  const nodo = normalizarManifiesto(lecturaNodo.manifiesto, "maggabox");
  const drive = normalizarManifiesto(lecturaDrive.manifiesto, "drive");
  const nodoEnLinea = opciones.nodoEnLinea
    ?? (nodo !== null && lecturaNodo.motivo !== "sin-nodo");
  return fusionarArboles(nodo, drive, {
    capaId: capa.id,
    capaNombre: capa.nombre,
    nodoEnLinea,
    motivoNodo: lecturaNodo.motivo,
    motivoDrive: lecturaDrive.motivo,
  });
}

/** Lee el registro de capas de la cuenta desde `entity_state(user:<uid>,'library-capas')`. */
export async function leerRegistroCapas(userId: string, ahora?: string): Promise<RegistroCapas> {
  try {
    const { getEntityState } = await import("@/lib/sync/entity-state");
    const fila = await getEntityState<unknown>({ kind: "user", id: userId }, LIBRARY_CAPAS_KEY);
    return normalizarRegistro(fila?.value, ahora);
  } catch {
    return normalizarRegistro(null, ahora);
  }
}

/** Guarda el registro (solo punteros). Devuelve true si la nube aceptó la escritura. */
export async function guardarRegistroCapas(userId: string, registro: RegistroCapas): Promise<boolean> {
  try {
    const { setEntityState } = await import("@/lib/sync/entity-state");
    const fila = await setEntityState<RegistroCapas>(
      { kind: "user", id: userId },
      LIBRARY_CAPAS_KEY,
      registro,
    );
    return fila !== null;
  } catch {
    return false;
  }
}

/**
 * Acceso de LECTURA por defecto para los cerebros de contexto del perfil activo:
 * devuelve los punteros de las capas de la cuenta (nunca su contenido).
 */
export async function leerCapasParaContexto(userId: string): Promise<RegistroCapas> {
  return leerRegistroCapas(userId);
}

const NOMBRE_MANIFIESTO = "manifiesto.json";

/**
 * Fuentes reales: el nodo se lee por el transporte que ya usa el control remoto
 * (`/api/mando/canal-preview`, solo local) y Drive con el token del usuario
 * (`carpetas-remotas.ts` + `gdrive-driver.ts`). Nunca se inventa una lista vacía:
 * cada fallo vuelve con su motivo.
 */
export function fuentesReales(): FuentesCapa {
  return {
    async leerNodo(capa) {
      try {
        const archivo = `${capa.id}/${NOMBRE_MANIFIESTO}`;
        const r = await fetch(
          `/api/mando/canal-preview?archivo=${encodeURIComponent(archivo)}`,
          { cache: "no-store" },
        );
        if (r.status === 404) return { manifiesto: null, motivo: "sin-nodo" };
        if (!r.ok) return { manifiesto: null, motivo: "error", detalle: `HTTP ${r.status}` };
        return { manifiesto: (await r.json()) as unknown };
      } catch (e) {
        return { manifiesto: null, motivo: "sin-nodo", detalle: (e as Error)?.message };
      }
    },
    async leerDrive(capa) {
      if (!capa.driveCarpetaId) return { manifiesto: null, motivo: "sin-cuenta" };
      try {
        const [{ tokenVigente }, { cuentaDe }, { listarArchivosDeCarpeta, descargar }] =
          await Promise.all([
            import("@/lib/storage/carpetas-remotas"),
            import("@/lib/storage/oauth-almacenamiento"),
            import("@/lib/storage/gdrive-driver"),
          ]);
        const token = await tokenVigente("google-drive");
        if (!token) {
          return {
            manifiesto: null,
            motivo: cuentaDe("google-drive") ? "sesion-caducada" : "sin-cuenta",
          };
        }
        const lista = await listarArchivosDeCarpeta(token, capa.driveCarpetaId);
        if (!lista.ok) return { manifiesto: null, motivo: "error", detalle: lista.error };
        const archivo = lista.archivos.find((a) => a.name === NOMBRE_MANIFIESTO);
        if (!archivo) return { manifiesto: null, motivo: "sin-manifiesto" };
        const descarga = await descargar(token, archivo.id);
        if (!descarga.ok || typeof descarga.contenido !== "string") {
          return { manifiesto: null, motivo: "error", detalle: descarga.error };
        }
        return { manifiesto: JSON.parse(descarga.contenido) as unknown };
      } catch (e) {
        return { manifiesto: null, motivo: "error", detalle: (e as Error)?.message };
      }
    },
  };
}
