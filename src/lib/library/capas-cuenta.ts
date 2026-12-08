"use client";

// Capas de la cuenta (BIB1201B): registro por cuenta con SOLO punteros y
// fusión de los manifiestos de Maggabox y Drive en un árbol honesto.
// Nada privado va a Supabase: solo id, nombre, nodo, ruta relativa, carpeta
// raíz de Drive y canal. El contenido se lee en vivo del nodo o de Drive.

export type InsigniaCapa =
  | "maggabox"
  | "drive"
  | "ambos"
  | "difiere"
  | "fuera-de-linea";

export type OrigenCapa = "maggabox" | "drive";

export interface CapaCuenta {
  id: string;
  nombre: string;
  nodo: string;
  rutaRelativa: string;
  driveId: string;
  canal: string;
  actualizadaEn?: string;
}

export interface RegistroCapas {
  version: 1;
  capas: CapaCuenta[];
  actualizado: string | null;
}

export interface ArchivoCapa {
  id: string;
  nombre: string;
  ruta: string;
  origen: OrigenCapa;
  insignia: InsigniaCapa;
  enlace?: string;
  enlaceDrive?: string;
  driveId?: string;
  sha256?: string;
  tamano?: number;
  mtime?: string;
  pesado?: boolean;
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

export interface ManifiestoNormalizado {
  version: number;
  actualizado: string | null;
  categorias: CategoriaCapa[];
}

export interface EstadoFuentes {
  hayRegistro: boolean;
  nodoEnLinea: boolean;
  driveConectado: boolean;
  /** false si la vista no intentó leer del nodo: no se avisa de una fuente que no se consultó. */
  nodoConsultado?: boolean;
  /** false si la vista no intentó leer de Drive: no se avisa de una fuente que no se consultó. */
  driveConsultado?: boolean;
}

export interface ResultadoCargaCapa {
  categorias: CategoriaCapa[];
  avisos: string[];
  totalArchivos: number;
  nodoEnLinea: boolean;
  driveConectado: boolean;
}

export const CLAVE_REGISTRO_CAPAS = "library-capas";

export const CAPA_SEMILLA_PRODUCCION: CapaCuenta = {
  id: "produccion-starseed",
  nombre: "Producción StarSeed",
  nodo: "maggabox",
  rutaRelativa: "capas_privadas/maggasukha/produccion-starseed",
  driveId: "1VdO_wGAMjJM4bGoIRIF_WovlZyYMuwqY",
  canal: "Producción audiovisual · diseño",
};

function texto(valor: unknown): string | undefined {
  return typeof valor === "string" && valor.trim() !== "" ? valor.trim() : undefined;
}

function numero(valor: unknown): number | undefined {
  const n = Number(valor);
  return Number.isFinite(n) && n >= 0 ? n : undefined;
}

function booleano(valor: unknown): boolean | undefined {
  return typeof valor === "boolean" ? valor : undefined;
}

function objeto(valor: unknown): Record<string, unknown> | null {
  return valor && typeof valor === "object" && !Array.isArray(valor)
    ? (valor as Record<string, unknown>)
    : null;
}

function lista(valor: unknown): unknown[] {
  return Array.isArray(valor) ? valor : [];
}

/** Identificador estable y legible a partir de un nombre. */
export function slugCapa(valor: string): string {
  return valor
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** Semilla del registro: la capa «Producción StarSeed», solo con punteros. */
export function registroSemilla(): RegistroCapas {
  return {
    version: 1,
    capas: [{ ...CAPA_SEMILLA_PRODUCCION }],
    actualizado: null,
  };
}

function limpiarCapa(valor: unknown): CapaCuenta | null {
  const fila = objeto(valor);
  if (!fila) return null;
  const nombre = texto(fila.nombre);
  const nodo = texto(fila.nodo);
  const rutaRelativa = texto(fila.rutaRelativa) ?? texto(fila.ruta);
  const driveId = texto(fila.driveId);
  const canal = texto(fila.canal);
  const id = texto(fila.id) ?? (nombre ? slugCapa(nombre) : undefined);
  if (!id || !nombre || !nodo || !rutaRelativa || !driveId || !canal) return null;
  const actualizadaEn = texto(fila.actualizadaEn) ?? texto(fila.actualizadoEn);
  return { id, nombre, nodo, rutaRelativa, driveId, canal, actualizadaEn };
}

/** Normaliza el registro leído de `entity_state`; descarta punteros incompletos. */
export function normalizarRegistro(valor: unknown): RegistroCapas {
  const fila = objeto(valor);
  if (!fila) return registroSemilla();
  const vistos = new Set<string>();
  const capas: CapaCuenta[] = [];
  for (const crudo of lista(fila.capas)) {
    const capa = limpiarCapa(crudo);
    if (!capa || vistos.has(capa.id)) continue;
    vistos.add(capa.id);
    capas.push(capa);
  }
  return {
    version: 1,
    capas: capas.length > 0 ? capas : registroSemilla().capas,
    actualizado: texto(fila.actualizado) ?? null,
  };
}

/** Suma capas nuevas y actualiza las que ya existían por `id` (sin duplicar). */
export function fusionarRegistro(
  actual: RegistroCapas,
  nuevas: CapaCuenta[],
): RegistroCapas {
  const porId = new Map<string, CapaCuenta>();
  for (const capa of actual.capas) porId.set(capa.id, capa);
  for (const capa of nuevas) porId.set(capa.id, { ...porId.get(capa.id), ...capa });
  return {
    version: 1,
    capas: Array.from(porId.values()),
    actualizado: new Date().toISOString(),
  };
}

/** ¿Tiene el manifiesto la forma mínima que espera la Biblioteca? */
export function validarManifiesto(data: unknown): boolean {
  const fila = objeto(data);
  return !!fila && Array.isArray(fila.categorias);
}

function origenDe(valor: unknown): OrigenCapa {
  return texto(valor) === "drive" ? "drive" : "maggabox";
}

function limpiarArchivo(
  valor: unknown,
  etapaId: string,
  indice: number,
): ArchivoCapa | null {
  const fila = objeto(valor);
  if (!fila) return null;
  const nombre = texto(fila.nombre) ?? texto(fila.name);
  const ruta = texto(fila.ruta) ?? texto(fila.path) ?? nombre;
  if (!nombre || !ruta) return null;
  const origen = origenDe(fila.origen);
  const sha256 = texto(fila.sha256) ?? texto(fila.sha);
  const enlace = texto(fila.enlace) ?? texto(fila.url) ?? texto(fila.url_nodo);
  const enlaceDrive = texto(fila.enlaceDrive) ?? texto(fila.url_drive) ?? texto(fila.driveUrl);
  const driveId = texto(fila.driveId) ?? texto(fila.drive_id);
  return {
    id: texto(fila.id) ?? `${etapaId}/${ruta}/${indice}`,
    nombre,
    ruta,
    origen,
    insignia: origen,
    enlace,
    enlaceDrive,
    driveId,
    sha256,
    tamano: numero(fila.tamano) ?? numero(fila.bytes) ?? numero(fila.size),
    mtime: texto(fila.mtime) ?? texto(fila.modificado),
    pesado: booleano(fila.pesado),
  };
}

function limpiarEtapa(valor: unknown, indice: number): EtapaCapa | null {
  const fila = objeto(valor);
  if (!fila) return null;
  const nombre = texto(fila.nombre) ?? texto(fila.name);
  if (!nombre) return null;
  const id = texto(fila.id) ?? slugCapa(nombre);
  const archivos: ArchivoCapa[] = [];
  lista(fila.archivos ?? fila.files).forEach((crudo, i) => {
    const archivo = limpiarArchivo(crudo, id, i);
    if (archivo) archivos.push(archivo);
  });
  return { id: id || `etapa-${indice}`, nombre, archivos };
}

function limpiarProyecto(valor: unknown, indice: number): ProyectoCapa | null {
  const fila = objeto(valor);
  if (!fila) return null;
  const nombre = texto(fila.nombre) ?? texto(fila.name);
  if (!nombre) return null;
  const id = texto(fila.id) ?? slugCapa(nombre);
  const etapas: EtapaCapa[] = [];
  lista(fila.etapas ?? fila.fases ?? fila.stages).forEach((crudo, i) => {
    const etapa = limpiarEtapa(crudo, i);
    if (etapa) etapas.push(etapa);
  });
  return { id: id || `proyecto-${indice}`, nombre, etapas };
}

function limpiarCategoria(valor: unknown, indice: number): CategoriaCapa | null {
  const fila = objeto(valor);
  if (!fila) return null;
  const nombre = texto(fila.nombre) ?? texto(fila.name);
  if (!nombre) return null;
  const id = texto(fila.id) ?? slugCapa(nombre);
  const proyectos: ProyectoCapa[] = [];
  lista(fila.proyectos ?? fila.casos ?? fila.projects).forEach((crudo, i) => {
    const proyecto = limpiarProyecto(crudo, i);
    if (proyecto) proyectos.push(proyecto);
  });
  return { id: id || `categoria-${indice}`, nombre, proyectos };
}

/** Convierte un manifiesto crudo en un árbol tolerante y sin campos privados. */
export function normalizarManifiesto(data: unknown): ManifiestoNormalizado {
  const fila = objeto(data);
  const categorias: CategoriaCapa[] = [];
  if (fila) {
    lista(fila.categorias).forEach((crudo, i) => {
      const categoria = limpiarCategoria(crudo, i);
      if (categoria) categorias.push(categoria);
    });
  }
  return {
    version: numero(fila?.version) ?? 1,
    actualizado: texto(fila?.actualizado) ?? texto(fila?.updatedAt) ?? null,
    categorias,
  };
}

interface ArchivoPlano {
  categoria: { id: string; nombre: string };
  proyecto: { id: string; nombre: string };
  etapa: { id: string; nombre: string };
  archivo: ArchivoCapa;
}

function aplanar(manifiesto: ManifiestoNormalizado): ArchivoPlano[] {
  const planos: ArchivoPlano[] = [];
  for (const categoria of manifiesto.categorias) {
    for (const proyecto of categoria.proyectos) {
      for (const etapa of proyecto.etapas) {
        for (const archivo of etapa.archivos) {
          planos.push({
            categoria: { id: categoria.id, nombre: categoria.nombre },
            proyecto: { id: proyecto.id, nombre: proyecto.nombre },
            etapa: { id: etapa.id, nombre: etapa.nombre },
            archivo,
          });
        }
      }
    }
  }
  return planos;
}

function claveDe(plano: ArchivoPlano): string {
  return [
    plano.categoria.id,
    plano.proyecto.id,
    plano.etapa.id,
    plano.archivo.ruta.replace(/^\/+/, "").toLowerCase(),
  ].join("|");
}

function iguales(a?: string, b?: string): boolean {
  return !!a && !!b && a.toLowerCase() === b.toLowerCase();
}

function insigniaDe(
  nodo: ArchivoCapa | undefined,
  drive: ArchivoCapa | undefined,
  nodoEnLinea: boolean,
): InsigniaCapa {
  if (nodo && drive) {
    if (nodo.sha256 && drive.sha256 && !iguales(nodo.sha256, drive.sha256)) return "difiere";
    return "ambos";
  }
  if (nodo) return nodoEnLinea ? "maggabox" : "fuera-de-linea";
  return "drive";
}

function fusionarArchivo(
  nodo: ArchivoCapa | undefined,
  drive: ArchivoCapa | undefined,
  nodoEnLinea: boolean,
): ArchivoCapa {
  const base = nodo ?? drive!;
  return {
    ...base,
    origen: nodo ? "maggabox" : "drive",
    insignia: insigniaDe(nodo, drive, nodoEnLinea),
    enlace: nodo?.enlace ?? drive?.enlace,
    enlaceDrive: drive?.enlaceDrive ?? drive?.enlace ?? nodo?.enlaceDrive,
    driveId: drive?.driveId ?? nodo?.driveId,
    sha256: nodo?.sha256 ?? drive?.sha256,
    tamano: nodo?.tamano ?? drive?.tamano,
    mtime: nodo?.mtime ?? drive?.mtime,
    pesado: nodo?.pesado ?? drive?.pesado,
  };
}

interface EntradaFusion {
  categoria: { id: string; nombre: string };
  proyecto: { id: string; nombre: string };
  etapa: { id: string; nombre: string };
  nodo?: ArchivoCapa;
  drive?: ArchivoCapa;
}

/**
 * Fusiona el manifiesto del nodo y el de Drive por ruta y calcula la insignia
 * de cada archivo. Sin nodo en línea, lo que solo vive en el nodo se marca
 * «fuera de línea»; nunca se inventan archivos que no estén en ningún lado.
 */
export function fusionarManifiestos(
  desdeNodo: unknown,
  desdeDrive: unknown,
  opciones: { nodoEnLinea?: boolean } = {},
): ManifiestoNormalizado {
  const nodoEnLinea = opciones.nodoEnLinea !== false;
  const nodo = normalizarManifiesto(desdeNodo);
  const drive = normalizarManifiesto(desdeDrive);
  const porClave = new Map<string, EntradaFusion>();

  for (const plano of aplanar(nodo)) {
    porClave.set(claveDe(plano), {
      categoria: plano.categoria,
      proyecto: plano.proyecto,
      etapa: plano.etapa,
      nodo: plano.archivo,
    });
  }
  for (const plano of aplanar(drive)) {
    const clave = claveDe(plano);
    const previo = porClave.get(clave);
    if (previo) previo.drive = plano.archivo;
    else {
      porClave.set(clave, {
        categoria: plano.categoria,
        proyecto: plano.proyecto,
        etapa: plano.etapa,
        drive: plano.archivo,
      });
    }
  }

  const categorias = new Map<string, CategoriaCapa>();
  const proyectos = new Map<string, ProyectoCapa>();
  const etapas = new Map<string, EtapaCapa>();

  for (const entrada of porClave.values()) {
    let categoria = categorias.get(entrada.categoria.id);
    if (!categoria) {
      categoria = { ...entrada.categoria, proyectos: [] };
      categorias.set(categoria.id, categoria);
    }
    const claveProyecto = `${entrada.categoria.id}|${entrada.proyecto.id}`;
    let proyecto = proyectos.get(claveProyecto);
    if (!proyecto) {
      proyecto = { ...entrada.proyecto, etapas: [] };
      proyectos.set(claveProyecto, proyecto);
      categoria.proyectos.push(proyecto);
    }
    const claveEtapa = `${claveProyecto}|${entrada.etapa.id}`;
    let etapa = etapas.get(claveEtapa);
    if (!etapa) {
      etapa = { ...entrada.etapa, archivos: [] };
      etapas.set(claveEtapa, etapa);
      proyecto.etapas.push(etapa);
    }
    etapa.archivos.push(fusionarArchivo(entrada.nodo, entrada.drive, nodoEnLinea));
  }

  const actualizado = nodo.actualizado ?? drive.actualizado ?? null;
  return { version: Math.max(nodo.version, drive.version), actualizado, categorias: Array.from(categorias.values()) };
}

/** Cuenta los archivos de todo el árbol (para el resumen de la capa). */
export function contarArchivos(categorias: CategoriaCapa[]): number {
  let total = 0;
  for (const categoria of categorias) {
    for (const proyecto of categoria.proyectos) {
      for (const etapa of proyecto.etapas) total += etapa.archivos.length;
    }
  }
  return total;
}

/**
 * Dice qué falta en vez de fingir una lista vacía. Devuelve los avisos que la
 * vista debe mostrar junto al árbol (o nada si ambas fuentes responden).
 */
export function avisosDeCapa(estado: EstadoFuentes): string[] {
  if (!estado.hayRegistro) return ["Esta cuenta todavía no tiene capas registradas."];
  // Solo se avisa de las fuentes que la vista consultó de verdad: una fuente que
  // ni se intentó no está «caída», simplemente no participa en esta lectura.
  const nodoConsultado = estado.nodoConsultado !== false;
  const driveConsultado = estado.driveConsultado !== false;
  const avisos: string[] = [];
  if (nodoConsultado && driveConsultado) {
    if (!estado.nodoEnLinea && !estado.driveConectado) {
      avisos.push("La Maggabox está fuera de línea y la sesión de Drive no está disponible: no se puede mostrar el árbol ahora.");
    } else if (!estado.nodoEnLinea) {
      avisos.push("La Maggabox está fuera de línea; se muestra solo lo que hay en Drive.");
    } else if (!estado.driveConectado) {
      avisos.push("La sesión de Drive no está disponible; se muestra solo lo que hay en la Maggabox.");
    }
  } else if (nodoConsultado && !estado.nodoEnLinea) {
    avisos.push("La Maggabox está fuera de línea; no se pudo leer el manifiesto del nodo.");
  } else if (driveConsultado && !estado.driveConectado) {
    avisos.push("La sesión de Drive no está disponible; no se pudo leer el manifiesto de Drive.");
  }
  return avisos;
}

/**
 * Carga una capa desde las fuentes que le inyecte la vista: el nodo por el
 * transporte de neurona/relevo y Drive con el token del usuario. Si una fuente
 * falla se sigue con la otra y se dice qué faltó.
 */
export async function cargarCapa(fuentes: {
  leerNodo?: () => Promise<unknown | null>;
  leerDrive?: () => Promise<unknown | null>;
  nodoEnLinea?: boolean;
}): Promise<ResultadoCargaCapa> {
  // Una vista que declara el nodo caído sí «consulta» la fuente (para avisar de
  // ella), aunque no intente leerlo; si ni se declara ni hay lector, no participa.
  const nodoConsultado = typeof fuentes.leerNodo === "function" || fuentes.nodoEnLinea === false;
  const driveConsultado = typeof fuentes.leerDrive === "function";
  let nodo: unknown | null = null;
  if (nodoConsultado && fuentes.nodoEnLinea !== false && fuentes.leerNodo) {
    try {
      nodo = await fuentes.leerNodo();
    } catch {
      nodo = null;
    }
  }
  let drive: unknown | null = null;
  if (driveConsultado && fuentes.leerDrive) {
    try {
      drive = await fuentes.leerDrive();
    } catch {
      drive = null;
    }
  }
  const nodoEnLinea = nodoConsultado && nodo !== null;
  const driveConectado = driveConsultado && drive !== null;
  const fusionado = fusionarManifiestos(nodo, drive, { nodoEnLinea });
  const avisos = avisosDeCapa({
    hayRegistro: true,
    nodoEnLinea,
    driveConectado,
    nodoConsultado,
    driveConsultado,
  });
  // El manifiesto llegó (de una u otra fuente) pero no trae categorías: se dice.
  // No es una lista vacía fingida, es una capa todavía sin árbol.
  if (fusionado.categorias.length === 0 && (nodo !== null || drive !== null)) {
    avisos.push("La capa no tiene categorías en su manifiesto todavía.");
  }
  return {
    categorias: fusionado.categorias,
    avisos,
    totalArchivos: contarArchivos(fusionado.categorias),
    nodoEnLinea,
    driveConectado,
  };
}

/** Lee el registro de capas de la cuenta; si aún no hay fila, devuelve la semilla. */
export async function leerRegistroCapas(userId: string): Promise<RegistroCapas> {
  if (!userId) return registroSemilla();
  try {
    const { getEntityState } = await import("@/lib/sync/entity-state");
    const fila = await getEntityState<unknown>({ kind: "user", id: userId }, CLAVE_REGISTRO_CAPAS);
    return normalizarRegistro(fila?.value);
  } catch {
    return registroSemilla();
  }
}

/** Guarda el registro (solo punteros). Best-effort: nunca lanza. */
export async function guardarRegistroCapas(
  userId: string,
  registro: RegistroCapas,
): Promise<boolean> {
  if (!userId) return false;
  try {
    const { setEntityState } = await import("@/lib/sync/entity-state");
    await setEntityState({ kind: "user", id: userId }, CLAVE_REGISTRO_CAPAS, registro);
    return true;
  } catch {
    return false;
  }
}

/** Suma o actualiza una capa en el registro de la cuenta y lo persiste. */
export async function registrarCapa(
  userId: string,
  capa: CapaCuenta,
): Promise<RegistroCapas> {
  const actual = await leerRegistroCapas(userId);
  const siguiente = fusionarRegistro(actual, [capa]);
  await guardarRegistroCapas(userId, siguiente);
  return siguiente;
}

/**
 * Lee el `manifiesto.json` de una capa por el transporte de neurona ya
 * registrado en `src/lib/storage/backends.ts`. Sin transporte devuelve null:
 * la vista pedirá entonces el de Drive.
 */
export async function leerManifiestoDelNodo(capa: CapaCuenta): Promise<unknown | null> {
  try {
    const { transporteNeuronaRegistrado } = await import("@/lib/storage/backends");
    const transporte = transporteNeuronaRegistrado(capa.nodo);
    if (!transporte) return null;
    const ruta = `${capa.rutaRelativa.replace(/\/+$/, "")}/manifiesto.json`;
    return await transporte.leerManifiesto(ruta);
  } catch {
    return null;
  }
}
