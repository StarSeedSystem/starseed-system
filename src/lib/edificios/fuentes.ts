/**
 * fuentes — Fuentes de datos inyectables para carpetas y archivos dinámicos (EDI1205B).
 * Módulo PURO: sin `node:*`, sin red, sin React.
 * Cada fuente dice de qué medio viene y de cuándo es. Si no contesta o no hay datos, se dice; nunca se inventa.
 */

export type MedioFuente = "mando" | "neuronas" | "cerebros" | "local" | "organos" | "telepatia" | "recursos" | "servidores";

export type FormatoFuente = "lista" | "tabla" | "grilla" | "galeria" | "detalle" | "calendario";

export interface MetadatosFuente {
  medio: MedioFuente;
  obtenidoEn: number | null;
  error: string | null;
  vacio: boolean;
}

export interface RespuestaFuente<T> {
  datos: T;
  metadatos: MetadatosFuente;
}

export type FuenteFetcher<T> = (opts?: { señal?: AbortSignal; timeoutMs?: number }) => Promise<RespuestaFuente<T>>;

export interface DefinicionFuente<T = unknown> {
  id: string;
  nombre: string;
  descripcion: string;
  medio: MedioFuente;
  formatoPorDefecto: FormatoFuente;
  fetcher: FuenteFetcher<T>;
}

export type FuenteId =
  | "mando-canales"
  | "mando-directores"
  | "mando-colas"
  | "mando-agentes"
  | "mando-medios"
  | "mando-nodos"
  | "neuronas-lista"
  | "neuronas-detalle"
  | "cerebros-compartidos"
  | "cerebros-sincronizacion"
  | "organos-computo"
  | "organos-memoria"
  | "organos-comunicacion"
  | "telepatia-fusiones"
  | "telepatia-procesos"
  | "telepatia-preferencias"
  | "local-documentos"
  | "local-paginas"
  | "local-medios"
  | "recursos-presupuestos"
  | "recursos-cuentas"
  | "recursos-creditos"
  | "servidores-backends"
  | "servidores-almacenamiento"
  | "servidores-computo";

export interface CatalogoFuentes {
  [id: string]: DefinicionFuente<unknown>;
}

function crearMetadatos(medio: MedioFuente, obtenidoEn: number | null, error: string | null, vacio: boolean): MetadatosFuente {
  return { medio, obtenidoEn, error, vacio };
}

async function fetchConTimeout<T>(
  url: string,
  opciones: { señal?: AbortSignal; timeoutMs?: number } = {}
): Promise<RespuestaFuente<T>> {
  const { señal, timeoutMs = 5000 } = opciones;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  if (señal) {
    señal.addEventListener("abort", () => controller.abort());
  }

  try {
    const respuesta = await fetch(url, { signal: controller.signal });
    clearTimeout(timeoutId);

    if (!respuesta.ok) {
      return {
        datos: null as T,
        metadatos: crearMetadatos("mando", Date.now(), `HTTP ${respuesta.status}`, true),
      };
    }

    const datos = (await respuesta.json()) as T;
    const vacio = datos === null || datos === undefined || (Array.isArray(datos) && datos.length === 0) || (typeof datos === "object" && Object.keys(datos).length === 0);

    return {
      datos,
      metadatos: crearMetadatos("mando", Date.now(), null, vacio),
    };
  } catch (e) {
    clearTimeout(timeoutId);
    const esAbort = e instanceof DOMException && e.name === "AbortError";
    return {
      datos: null as T,
      metadatos: crearMetadatos("mando", Date.now(), esAbort ? "Tiempo agotado" : String(e), true),
    };
  }
}

type CanalesMando = Array<{ id: string; nombre: string; estado: string; mensajes: number }>;
type DirectoresMando = Array<{ id: string; nombre: string; rol: string; activo: boolean }>;
type ColasMando = Array<{ id: string; nombre: string; pendientes: number; enCurso: number; completadas: number }>;
type AgentesMando = Array<{ id: string; nombre: string; modelo: string; estado: string; tareas: number }>;
type MediosMando = Array<{ id: string; nombre: string; tipo: string; disponible: boolean; carga: number }>;
type NodosMando = Array<{ id: string; nombre: string; tipo: string; estado: string; ultimaConexion: number }>;

export const fuentesMando: CatalogoFuentes = {
  "mando-canales": {
    id: "mando-canales",
    nombre: "Canales de Genesis",
    descripcion: "Canales de comunicación del enjambre (Telegram, chat, avisos).",
    medio: "mando",
    formatoPorDefecto: "lista",
    fetcher: () => fetchConTimeout<CanalesMando>("/api/mando/canales"),
  },
  "mando-directores": {
    id: "mando-directores",
    nombre: "Directores Activos",
    descripcion: "Directores de MetaGenesis y su estado actual.",
    medio: "mando",
    formatoPorDefecto: "lista",
    fetcher: () => fetchConTimeout<DirectoresMando>("/api/mando/directores"),
  },
  "mando-colas": {
    id: "mando-colas",
    nombre: "Colas de Tareas",
    descripcion: "Colas de trabajo del orquestador con conteos por estado.",
    medio: "mando",
    formatoPorDefecto: "tabla",
    fetcher: () => fetchConTimeout<ColasMando>("/api/mando/colas"),
  },
  "mando-agentes": {
    id: "mando-agentes",
    nombre: "Agentes Escribiendo",
    descripcion: "Agentes activos en el enjambre y sus tareas actuales.",
    medio: "mando",
    formatoPorDefecto: "lista",
    fetcher: () => fetchConTimeout<AgentesMando>("/api/mando/agentes"),
  },
  "mando-medios": {
    id: "mando-medios",
    nombre: "Medios Disponibles",
    descripcion: "Medios de ejecución (local, nube, Cloudroom) y su disponibilidad.",
    medio: "mando",
    formatoPorDefecto: "grilla",
    fetcher: () => fetchConTimeout<MediosMando>("/api/mando/medios"),
  },
  "mando-nodos": {
    id: "mando-nodos",
    nombre: "Nodos del Enjambre",
    descripcion: "Nodos registrados (Mac, A1, Maggabox, Cloudroom, nube).",
    medio: "mando",
    formatoPorDefecto: "detalle",
    fetcher: () => fetchConTimeout<NodosMando>("/api/mando/nodos"),
  },
};

type NeuronasLista = Array<{ id: string; alias: string; aparato: string; online: boolean; ultimaSenial: number }>;
type NeuronaDetalle = { id: string; alias: string; aparato: string; capacidades: string[]; medios: string[]; latido: number };

export const fuentesNeuronas: CatalogoFuentes = {
  "neuronas-lista": {
    id: "neuronas-lista",
    nombre: "Neuronas Conectadas",
    descripcion: "Lista de neuronas (aparatos) de la cuenta con estado online.",
    medio: "neuronas",
    formatoPorDefecto: "lista",
    fetcher: () => fetchConTimeout<NeuronasLista>("/api/neuronas/lista"),
  },
  "neuronas-detalle": {
    id: "neuronas-detalle",
    nombre: "Detalle de Neurona",
    descripcion: "Información completa de una neurona: capacidades, medios, latido.",
    medio: "neuronas",
    formatoPorDefecto: "detalle",
    fetcher: async (opts) => {
      const url = "/api/neuronas/detalle";
      return fetchConTimeout<NeuronaDetalle>(url, opts);
    },
  },
};

type CerebrosCompartidos = Array<{ id: string; nombre: string; dueno: string; alcance: string; elementos: number }>;
type CerebrosSincronizacion = Array<{ id: string; cerebroId: string; estado: string; ultimaSync: number; elementos: number }>;

export const fuentesCerebros: CatalogoFuentes = {
  "cerebros-compartidos": {
    id: "cerebros-compartidos",
    nombre: "Cerebros Compartidos",
    descripcion: "Cerebros accesibles desde esta cuenta (grupos, páginas, comunidades).",
    medio: "cerebros",
    formatoPorDefecto: "grilla",
    fetcher: () => fetchConTimeout<CerebrosCompartidos>("/api/cerebros/compartidos"),
  },
  "cerebros-sincronizacion": {
    id: "cerebros-sincronizacion",
    nombre: "Sincronización de Cerebros",
    descripcion: "Estado de sincronización de cerebros vinculados.",
    medio: "cerebros",
    formatoPorDefecto: "lista",
    fetcher: () => fetchConTimeout<CerebrosSincronizacion>("/api/cerebros/sincronizacion"),
  },
};

type OrganosComputo = Array<{ id: string; nombre: string; nodoId: string; capacidad: number; usado: number }>;
type OrganosMemoria = Array<{ id: string; nombre: string; nodoId: string; totalGB: number; libreGB: number }>;
type OrganosComunicacion = Array<{ id: string; nombre: string; tipo: string; nodos: string[]; latenciaMs: number }>;

export const fuentesOrganos: CatalogoFuentes = {
  "organos-computo": {
    id: "organos-computo",
    nombre: "Órganos de Cómputo",
    descripcion: "Recursos de cómputo distribuidos entre neuronas.",
    medio: "organos",
    formatoPorDefecto: "lista",
    fetcher: () => fetchConTimeout<OrganosComputo>("/api/organos/computo"),
  },
  "organos-memoria": {
    id: "organos-memoria",
    nombre: "Órganos de Memoria",
    descripcion: "Almacenamiento distribuido entre neuronas.",
    medio: "organos",
    formatoPorDefecto: "lista",
    fetcher: () => fetchConTimeout<OrganosMemoria>("/api/organos/memoria"),
  },
  "organos-comunicacion": {
    id: "organos-comunicacion",
    nombre: "Órganos de Comunicación",
    descripcion: "Canales de comunicación entre neuronas (WebRTC, mesh, relé).",
    medio: "organos",
    formatoPorDefecto: "lista",
    fetcher: () => fetchConTimeout<OrganosComunicacion>("/api/organos/comunicacion"),
  },
};

type TelepatiaFusiones = Array<{ id: string; cerebroA: string; cerebroB: string; estado: string; desde: number }>;
type TelepatiaProcesos = Array<{ id: string; origen: string; destino: string; tipo: string; activo: boolean }>;
type TelepatiaPreferencias = Array<{ clave: string; valor: string; compartida: boolean }>;

export const fuentesTelepatia: CatalogoFuentes = {
  "telepatia-fusiones": {
    id: "telepatia-fusiones",
    nombre: "Fusiones Activas",
    descripcion: "Fusiones de cerebros en curso (telepatía).",
    medio: "telepatia",
    formatoPorDefecto: "lista",
    fetcher: () => fetchConTimeout<TelepatiaFusiones>("/api/telepatia/fusiones"),
  },
  "telepatia-procesos": {
    id: "telepatia-procesos",
    nombre: "Procesos Prestados",
    descripcion: "Procesos prestados entre cerebros fusionados.",
    medio: "telepatia",
    formatoPorDefecto: "lista",
    fetcher: () => fetchConTimeout<TelepatiaProcesos>("/api/telepatia/procesos"),
  },
  "telepatia-preferencias": {
    id: "telepatia-preferencias",
    nombre: "Preferencias Compartidas",
    descripcion: "Preferencias sincronizadas entre cerebros fusionados.",
    medio: "telepatia",
    formatoPorDefecto: "detalle",
    fetcher: () => fetchConTimeout<TelepatiaPreferencias>("/api/telepatia/preferencias"),
  },
};

type LocalDocumentos = Array<{ id: string; nombre: string; tipo: string; actualizadoEn: number }>;
type LocalPaginas = Array<{ id: string; slug: string; titulo: string; estado: string }>;
type LocalMedios = Array<{ id: string; nombre: string; tipo: string; url: string }>;

export const fuentesLocal: CatalogoFuentes = {
  "local-documentos": {
    id: "local-documentos",
    nombre: "Documentos Locales",
    descripcion: "Documentos guardados en el almacenamiento local del navegador.",
    medio: "local",
    formatoPorDefecto: "lista",
    fetcher: async () => {
      try {
        const datos = JSON.parse(localStorage.getItem("starseed.documentos") || "[]") as LocalDocumentos;
        return { datos, metadatos: crearMetadatos("local", Date.now(), null, datos.length === 0) };
      } catch {
        return { datos: [] as LocalDocumentos, metadatos: crearMetadatos("local", Date.now(), "Error al leer localStorage", true) };
      }
    },
  },
  "local-paginas": {
    id: "local-paginas",
    nombre: "Páginas Locales",
    descripcion: "Páginas creadas y guardadas localmente.",
    medio: "local",
    formatoPorDefecto: "grilla",
    fetcher: async () => {
      try {
        const datos = JSON.parse(localStorage.getItem("starseed.paginas") || "[]") as LocalPaginas;
        return { datos, metadatos: crearMetadatos("local", Date.now(), null, datos.length === 0) };
      } catch {
        return { datos: [] as LocalPaginas, metadatos: crearMetadatos("local", Date.now(), "Error al leer localStorage", true) };
      }
    },
  },
  "local-medios": {
    id: "local-medios",
    nombre: "Medios Locales",
    descripcion: "Archivos multimedia referenciados localmente.",
    medio: "local",
    formatoPorDefecto: "galeria",
    fetcher: async () => {
      try {
        const datos = JSON.parse(localStorage.getItem("starseed.medios") || "[]") as LocalMedios;
        return { datos, metadatos: crearMetadatos("local", Date.now(), null, datos.length === 0) };
      } catch {
        return { datos: [] as LocalMedios, metadatos: crearMetadatos("local", Date.now(), "Error al leer localStorage", true) };
      }
    },
  },
};

type RecursosPresupuestos = Array<{ id: string; nombre: string; asignado: number; gastado: number; moneda: string }>;
type RecursosCuentas = Array<{ id: string; nombre: string; tipo: string; saldo: number }>;
type RecursosCreditos = Array<{ id: string; proveedor: string; creditos: number; limite: number; renovacion: string }>;

export const fuentesRecursos: CatalogoFuentes = {
  "recursos-presupuestos": {
    id: "recursos-presupuestos",
    nombre: "Presupuestos",
    descripcion: "Presupuestos del proyecto con asignación y gasto.",
    medio: "recursos",
    formatoPorDefecto: "tabla",
    fetcher: () => fetchConTimeout<RecursosPresupuestos>("/api/recursos/presupuestos"),
  },
  "recursos-cuentas": {
    id: "recursos-cuentas",
    nombre: "Cuentas y Cuotas",
    descripcion: "Cuentas de facturación y cuotas de uso.",
    medio: "recursos",
    formatoPorDefecto: "lista",
    fetcher: () => fetchConTimeout<RecursosCuentas>("/api/recursos/cuentas"),
  },
  "recursos-creditos": {
    id: "recursos-creditos",
    nombre: "Créditos API",
    descripcion: "Créditos disponibles por proveedor de IA.",
    medio: "recursos",
    formatoPorDefecto: "detalle",
    fetcher: () => fetchConTimeout<RecursosCreditos>("/api/recursos/creditos"),
  },
};

type ServidoresBackends = Array<{ id: string; nombre: string; url: string; estado: string; latenciaMs: number }>;
type ServidoresAlmacenamiento = Array<{ id: string; nombre: string; tipo: string; usadoGB: number; totalGB: number }>;
type ServidoresComputo = Array<{ id: string; nombre: string; gpu: string; estado: string; cola: number }>;

export const fuentesServidores: CatalogoFuentes = {
  "servidores-backends": {
    id: "servidores-backends",
    nombre: "Backends",
    descripcion: "Servidores backend registrados y su estado.",
    medio: "servidores",
    formatoPorDefecto: "lista",
    fetcher: () => fetchConTimeout<ServidoresBackends>("/api/servidores/backends"),
  },
  "servidores-almacenamiento": {
    id: "servidores-almacenamiento",
    nombre: "Almacenamiento",
    descripcion: "Servidores de almacenamiento (Supabase, S3, local).",
    medio: "servidores",
    formatoPorDefecto: "lista",
    fetcher: () => fetchConTimeout<ServidoresAlmacenamiento>("/api/servidores/almacenamiento"),
  },
  "servidores-computo": {
    id: "servidores-computo",
    nombre: "Cómputo",
    descripcion: "Servidores de cómputo (GPU, CPU, inferencia).",
    medio: "servidores",
    formatoPorDefecto: "detalle",
    fetcher: () => fetchConTimeout<ServidoresComputo>("/api/servidores/computo"),
  },
};

export const CATALOGO_FUENTES: CatalogoFuentes = {
  ...fuentesMando,
  ...fuentesNeuronas,
  ...fuentesCerebros,
  ...fuentesOrganos,
  ...fuentesTelepatia,
  ...fuentesLocal,
  ...fuentesRecursos,
  ...fuentesServidores,
};

export function obtenerFuente<T = unknown>(id: FuenteId): DefinicionFuente<T> | undefined {
  return CATALOGO_FUENTES[id] as DefinicionFuente<T> | undefined;
}

export function fuentesPorMedio(medio: MedioFuente): DefinicionFuente<unknown>[] {
  return Object.values(CATALOGO_FUENTES).filter((f) => f.medio === medio);
}

export function fuentesParaPiso(funcion: string): DefinicionFuente<unknown>[] {
  const mapa: Record<string, FuenteId[]> = {
    operaciones: ["mando-canales", "mando-directores", "mando-colas"],
    desarrollo: ["mando-agentes", "mando-colas", "mando-medios"],
    nodos: ["neuronas-lista", "neuronas-detalle", "mando-nodos"],
    servidores: ["servidores-backends", "servidores-almacenamiento", "servidores-computo"],
    recursos: ["recursos-presupuestos", "recursos-cuentas", "recursos-creditos"],
    contenidos: ["local-documentos", "local-paginas", "local-medios"],
    comunidad: ["cerebros-compartidos", "cerebros-sincronizacion"],
    libre: [],
  };
  const ids = mapa[funcion] || [];
  return ids.map((id) => CATALOGO_FUENTES[id]).filter(Boolean) as DefinicionFuente<unknown>[];
}

export function formatearMetadatos(m: MetadatosFuente): string {
  const partes: string[] = [];
  partes.push(`medio: ${m.medio}`);
  if (m.obtenidoEn) {
    const fecha = new Date(m.obtenidoEn).toLocaleString("es-ES", { hour12: false });
    partes.push(`obtenido: ${fecha}`);
  }
  if (m.error) {
    partes.push(`error: ${m.error}`);
  }
  if (m.vacio) {
    partes.push("sin datos");
  }
  return partes.join(" · ");
}