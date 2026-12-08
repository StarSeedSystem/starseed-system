// Recuerdos de las cápsulas Memvid y LEANN en Astraura (MVD1027F-d1c, LNN1028F) —
// módulo PURO: sin red, sin disco, sin procesos. Solo lógica de búsqueda,
// filtrado por alcance y detección de fuga. La E/S real (fetch a /api/memorias/capsulas
// y al servidor LEANN del A1) se inyecta como dependencia para que sea testeable.
import {
  capsulasParaContexto,
  alcanceDe,
  type ContextoCapsulas,
  type SujetoMemoria,
} from "@/lib/memorias/capsulas";
import { fundirRecuerdos as fundirRecuerdosLibreria, type Recuerdo } from "@/lib/memorias/fusion-recuerdos";
import {
  filtrarParaAlcance,
  detectarFuga,
  alcanceVisiblePara,
  type ActorMemoria,
  type AlcanceMemoria,
  type FragmentoMemoria,
} from "@/lib/nucleo/alcance-memoria";

// Re-exports para tests y uso externo
export { alcanceVisiblePara, type AlcanceMemoria } from "@/lib/nucleo/alcance-memoria";
export { alcanceDe } from "@/lib/memorias/capsulas";
export { fundirRecuerdos as fundirRecuerdosLibreria, pesoVectorPara } from "@/lib/memorias/fusion-recuerdos";

/** Acierto de Memvid (palabras clave + tiempo). */
export interface AciertoMemvid {
  titulo: string;
  texto: string;
  uri?: string;
  ts?: number;
  alcance?: AlcanceMemoria;
}

/** Acierto de LEANN (significado semántico). */
export interface AciertoLeann {
  id: string;
  puntuacion: number;
  texto: string;
  metadatos?: Record<string, string | number>;
}

/** Opciones de búsqueda LEANN. */
export interface OpcionesBuscarLeann {
  k?: number;
  filtros?: Record<string, unknown>;
  pesoVector?: number;
}

/** Función de búsqueda Memvid inyectada (en vivo llama al backend; en tests: fake). */
export type BuscarMemvidFn = (
  sujeto: SujetoMemoria,
  consulta: string,
  k: number,
) => Promise<AciertoMemvid[] | null>;

/** Alias retrocompatible para tests existentes. */
export type BuscarCapsulaFn = BuscarMemvidFn;

/** Función de búsqueda LEANN inyectada (en vivo llama al servidor LEANN del A1; en tests: fake). */
export type BuscarLeannFn = (
  indice: string,
  consulta: string,
  opciones: OpcionesBuscarLeann,
) => Promise<AciertoLeann[] | null>;

/** Opciones del `recordar` multimodal (Memvid + LEANN, devuelve Recordar). */
export interface RecordarMultimodalOpciones {
  consulta: string;
  contexto: ContextoCapsulas & { actor: ActorMemoria };
  /** Función de búsqueda Memvid inyectada. */
  buscarMemvid: BuscarMemvidFn;
  /** Función de búsqueda LEANN inyectada. */
  buscarLeann: BuscarLeannFn;
  esModeloNube?: boolean;
  timeoutMs?: number;
  memoryScope?: string;
  pesoVector?: number;
}

/** Opciones del `recordarDeCapsulas` clásico (solo Memvid, devuelve string). */
export interface RecordarOpciones {
  consulta: string;
  contexto: ContextoCapsulas & { actor: ActorMemoria };
  buscar: BuscarMemvidFn;
  esModeloNube?: boolean;
  timeoutMs?: number;
  memoryScope?: string;
}

/** Resultado de `recordar`: tres bloques (Memvid, LEANN, fusionado). */
export interface Recordar {
  memoria: string;
  leann: string;
  combinado: string;
}

const PESO_VECTOR_POR_DEFECTO = 0.5;
/** Máximo de fragmentos totales que se devuelven. */
const MAX_FRAGMENTOS = 6;
/** k por cápsula. */
const K_POR_CAPSULA = 4;
/** Tope total en ms para el `recordar` multimodal. */
const TOPE_MS_MULTIMODAL = 900;
/** Umbral de palabras para juicio barato: menos de 4 palabras sin «?» no busca. */
const MINIMO_PALABRAS = 4;

function memoriaScopeActivaCapsulas(scope?: string): boolean {
  return scope !== "personal";
}

function consultaMereceBusqueda(consulta: string): boolean {
  const limpia = consulta.trim();
  return limpia.length > 0 && (limpia.includes("?") || limpia.split(/\s+/).length >= MINIMO_PALABRAS);
}

function fragmentoMemoriaDeRecuerdo(recuerdo: Recuerdo): FragmentoMemoria {
  return {
    id: recuerdo.uri || `rec-${Date.now()}`,
    alcance: recuerdo.alcance,
    texto: recuerdo.texto,
    origen: recuerdo.titulo ?? recuerdo.fuente,
    at: recuerdo.ts ?? Date.now(),
  };
}

function recuerdosDeFragmentos(fragmentos: FragmentoMemoria[]): Recuerdo[] {
  return fragmentos.map((fr) => ({
    uri: fr.id,
    texto: fr.texto,
    titulo: fr.origen,
    ts: fr.at,
    fuente: fr.origen as "memvid" | "leann",
    alcance: fr.alcance,
  }));
}

function aBloque(titulo: string, fragmentos: FragmentoMemoria[]): string {
  if (fragmentos.length === 0) return "";
  let bloque = `${titulo}:\n`;
  for (const fr of fragmentos) {
    bloque += `- ${fr.texto}\n`;
  }
  return bloque.trimEnd();
}

/** Nombre del índice LEANN de un sujeto (igual que el nombre de la cápsula sin parte ni extensión). */
function nombreIndiceLeann(sujeto: SujetoMemoria): string {
  return `${sujeto.tipo}-${sujeto.id}-${alcanceDe(sujeto)}`.toLowerCase().replace(/[^a-z0-9-]/g, "-");
}

export async function recordar(opts: RecordarMultimodalOpciones): Promise<Recordar> {
  const {
    consulta,
    contexto,
    buscarMemvid,
    buscarLeann,
    esModeloNube = false,
    timeoutMs = TOPE_MS_MULTIMODAL,
    memoryScope,
    pesoVector = PESO_VECTOR_POR_DEFECTO,
  } = opts;

  if (!consultaMereceBusqueda(consulta) || !memoriaScopeActivaCapsulas(memoryScope)) {
    return { memoria: "", leann: "", combinado: "" };
  }

  const actor = contexto.actor;
  const permitidos = alcanceVisiblePara(actor);
  const capsulas = capsulasParaContexto(contexto, actor);
  if (permitidos.length === 0 || capsulas.length === 0) {
    return { memoria: "", leann: "", combinado: "" };
  }

  const controlador = new AbortController();
  const temporizador = setTimeout(() => controlador.abort(), timeoutMs);

  try {
    const resultadosMemvidF: FragmentoMemoria[] = [];
    const resultadosLeannF: FragmentoMemoria[] = [];

    const promises: Promise<void>[] = capsulas.map(async (capsula) => {
      const sujeto = capsula.sujeto;
      const [memvidRaw, leannRaw] = await Promise.all([
        buscarMemvid(sujeto, consulta, K_POR_CAPSULA),
        buscarLeann(nombreIndiceLeann(sujeto), consulta, {
          k: K_POR_CAPSULA,
          filtros: { alcance: { in: permitidos } },
          pesoVector,
        }),
      ]);

      const alcanceCapsula = alcanceDe(sujeto);
      if (memvidRaw) {
        const frs = memvidRaw.map((a) => ({
          id: a.uri ?? `memvid-${Date.now()}`,
          alcance: a.alcance ?? alcanceCapsula,
          texto: a.texto,
          origen: a.titulo ?? "Memvid",
          at: a.ts ?? Date.now(),
        }));
        resultadosMemvidF.push(...filtrarParaAlcance(frs, permitidos));
      }
      if (leannRaw) {
        const frs = leannRaw.map((a) => ({
          id: a.id || `leann-${Date.now()}`,
          alcance: (a.metadatos?.alcance as AlcanceMemoria) ?? alcanceCapsula,
          texto: a.texto,
          origen: "LEANN",
          at: Date.now(),
        }));
        resultadosLeannF.push(...filtrarParaAlcance(frs, permitidos));
      }
    });

    await Promise.all(promises);

    // Convertir a Recuerdo[] para fundir
    const recuerdosMemvid = recuerdosDeFragmentos(resultadosMemvidF);
    const recuerdosLeann = recuerdosDeFragmentos(resultadosLeannF);

    const combinadoRecuerdos = fundirRecuerdosLibreria([recuerdosMemvid, recuerdosLeann]);

    const memoria = aBloque("RECUERDOS (cápsulas Memvid)", resultadosMemvidF);
    const leann = aBloque("RECUERDOS (significado LEANN)", resultadosLeannF);
    const combinadoFragmentos = combinadoRecuerdos.map(fragmentoMemoriaDeRecuerdo);
    const combinadoStr = aBloque("RECUERDOS (memoria + significado)", combinadoFragmentos);

    let combinadoFinal = combinadoStr;
    if (esModeloNube && combinadoRecuerdos.length > 0) {
      // Filtrar fragmentos personales para detectar fuga
      const personalesF = combinadoRecuerdos
        .filter((r) => r.alcance === "personal")
        .map(fragmentoMemoriaDeRecuerdo);
      if (personalesF.length > 0) {
        const fugas = detectarFuga(combinadoStr, personalesF);
        if (fugas.length > 0) combinadoFinal = "[FUGA DETECTADA] " + combinadoFinal;
      }
    }

    return { memoria, leann, combinado: combinadoFinal };
  } catch {
    return { memoria: "", leann: "", combinado: "" };
  } finally {
    clearTimeout(temporizador);
  }
}

export async function recordarDeCapsulas(opts: RecordarOpciones): Promise<string> {
  const res = await recordar({
    consulta: opts.consulta,
    contexto: opts.contexto,
    buscarMemvid: opts.buscar,
    buscarLeann: async () => [],
    esModeloNube: opts.esModeloNube,
    timeoutMs: opts.timeoutMs,
    memoryScope: opts.memoryScope,
  });
  return res.memoria || res.combinado;
}
