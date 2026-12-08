// Recuerdos de las cápsulas Memvid y LEANN en Astraura (MVD1027F-d1c, LNN1028F) —
// módulo PURO: sin red, sin disco, sin procesos. Solo lógica de búsqueda,
// filtrado por alcance y detección de fuga. La E/S real (fetch a /api/memorias/capsulas)
// se inyecta como dependencia para que sea testeable.
import {
  capsulasParaContexto,
  alcanceDe,
  type ContextoCapsulas,
  type SujetoMemoria,
} from "@/lib/memorias/capsulas";
import {
  fundirRecuerdos,
  pesoVectorPara,
  type Recuerdo,
} from "@/lib/memorias/fusion-recuerdos";
import {
  filtrarParaAlcance,
  detectarFuga,
  alcanceVisiblePara,
  type FragmentoMemoria,
  type ActorMemoria,
  type AlcanceMemoria,
} from "@/lib/nucleo/alcance-memoria";

export { alcanceVisiblePara, type AlcanceMemoria } from "@/lib/nucleo/alcance-memoria";
export { alcanceDe } from "@/lib/memorias/capsulas";
export { fundirRecuerdos, pesoVectorPara } from "@/lib/memorias/fusion-recuerdos";

export interface AciertoMemvid {
  titulo: string;
  texto: string;
  uri?: string;
  ts?: number;
  alcance?: AlcanceMemoria;
}

export interface AciertoLeann {
  id: string;
  puntuacion: number;
  texto: string;
  metadatos?: Record<string, string | number>;
}

export interface OpcionesBuscarLeann {
  k?: number;
  filtros?: Record<string, unknown>;
  pesoVector?: number;
}

export type BuscarMemvidFn = (
  sujeto: SujetoMemoria,
  consulta: string,
  k: number,
) => Promise<AciertoMemvid[] | null>;

export type BuscarLeannFn = (
  indice: string,
  consulta: string,
  opciones: OpcionesBuscarLeann,
) => Promise<AciertoLeann[] | null>;

export interface RecordarOpciones {
  consulta: string;
  contexto: ContextoCapsulas & { actor: ActorMemoria };
  buscar: BuscarMemvidFn;
  esModeloNube?: boolean;
  timeoutMs?: number;
  memoryScope?: string;
}

export interface RecordarMultimodalOpciones {
  consulta: string;
  contexto: ContextoCapsulas & { actor: ActorMemoria };
  buscarMemvid: BuscarMemvidFn;
  buscarLeann: BuscarLeannFn;
  esModeloNube?: boolean;
  timeoutMs?: number;
  memoryScope?: string;
  pesoVector?: number;
}

export interface Recordar {
  memoria: string;
  leann: string;
  combinado: string;
}

const PESO_VECTOR_POR_DEFECTO = 0.7;
const MAX_FRAGMENTOS = 6;
const K_POR_CAPSULA = 4;
const TOPE_MS_AUTOMATICO = 900;
const MINIMO_PALABRAS = 4;

function memoriaScopeActiva(scope?: string): boolean {
  return scope !== "personal";
}

function consultaMereceBusqueda(consulta: string): boolean {
  const limpia = consulta.trim();
  return limpia.length > 0 && (limpia.includes("?") || limpia.split(/\s+/).length >= MINIMO_PALABRAS);
}

function nombreIndiceLeann(sujeto: SujetoMemoria): string {
  return `${sujeto.tipo}-${sujeto.id}-${alcanceDe(sujeto)}`.toLowerCase().replace(/[^a-z0-9-]/g, "-");
}

function aFragmentoDeMemvid(acierto: AciertoMemvid, alcance: AlcanceMemoria): FragmentoMemoria {
  return {
    id: acierto.uri ?? `memvid-${Date.now()}`,
    alcance: acierto.alcance ?? alcance,
    texto: acierto.texto,
    origen: acierto.titulo ?? "Memvid",
    at: acierto.ts ?? Date.now(),
  };
}

function aFragmentoDeLeann(acierto: AciertoLeann, alcance: AlcanceMemoria): FragmentoMemoria {
  return {
    id: acierto.id || `leann-${Date.now()}`,
    alcance: (acierto.metadatos?.alcance as AlcanceMemoria) ?? alcance,
    texto: acierto.texto,
    origen: "LEANN",
    at: Date.now(),
  };
}

function aBloqueMemvid(fragmentos: FragmentoMemoria[]): string {
  if (fragmentos.length === 0) return "";
  let bloque = "RECUERDOS (cápsulas Memvid):\n";
  for (const fr of fragmentos) {
    bloque += `- ${fr.texto}\n`;
  }
  return bloque.trimEnd();
}

function aBloqueLeann(fragmentos: FragmentoMemoria[]): string {
  if (fragmentos.length === 0) return "";
  let bloque = "RECUERDOS (significado LEANN):\n";
  for (const fr of fragmentos) {
    bloque += `- ${fr.texto}\n`;
  }
  return bloque.trimEnd();
}

function aBloqueCombinado(recuerdos: Recuerdo[]): string {
  if (recuerdos.length === 0) return "";
  let bloque = "RECUERDOS (memoria + significado):\n";
  for (const fr of(recuerdos) as unknown as FragmentoMemoria[]) {
    bloque += `- ${fr.texto}\n`;
  }
  return bloque.trimEnd();
}

export async function recordar(opts: RecordarMultimodalOpciones): Promise<Recordar> {
  const {
    consulta,
    contexto,
    buscarMemvid,
    buscarLeann,
    esModeloNube = false,
    timeoutMs = TOPE_MS_AUTOMATICO,
    memoryScope,
    pesoVector = PESO_VECTOR_POR_DEFECTO,
  } = opts;

  if (!consultaMereceBusqueda(consulta)) {
    return { memoria: "", leann: "", combinado: "" };
  }

  if (!memoriaScopeActiva(memoryScope)) {
    return { memoria: "", leann: "", combinado: "" };
  }

  const actor = contexto.actor;
  const permitidos = alcanceVisiblePara(actor);
  if (permitidos.length === 0) {
    return { memoria: "", leann: "", combinado: "" };
  }

  const capsulas = capsulasParaContexto(contexto, actor);
  if (capsulas.length === 0) {
    return { memoria: "", leann: "", combinado: "" };
  }

  const controlador = new AbortController();
  const temporizador = setTimeout(() => controlador.abort(), timeoutMs);

  try {
    const resultadosMemvid: FragmentoMemoria[] = [];
    const resultadosLeann: FragmentoMemoria[] = [];

    const promises: Promise<void>[] = capsulas.map(async (capsula) => {
      const sujeto = capsula.sujeto;
      const indiceLeann = nombreIndiceLeann(sujeto);
      const pesoVectorUso = pesoVectorPara(consulta);

      const [memvidRaw, leannRaw] = await Promise.all([
        buscarMemvid(sujeto, consulta, K_POR_CAPSULA),
        buscarLeann(indiceLeann, consulta, {
          k: K_POR_CAPSULA,
          filtros: { alcance: { in: permitidos } },
          pesoVector: pesoVectorUso,
        }),
      ]);

      const alcanceCapsula = alcanceDe(sujeto);

      if (memvidRaw && memvidRaw.length > 0) {
        const frs = memvidRaw.map((a) => aFragmentoDeMemvid(a, alcanceCapsula));
        const filtrados = filtrarParaAlcance(frs, permitidos);
        resultadosMemvid.push(...filtrados);
      }

      if (leannRaw && leannRaw.length > 0) {
        const frs = leannRaw.map((a) => aFragmentoDeLeann(a, alcanceCapsula));
        const filtrados = filtrarParaAlcance(frs, permitidos);
        resultadosLeann.push(...filtrados);
      }
    });

    await Promise.all(promises);

    const memvidLimitado = resultadosMemvid.slice(0, MAX_FRAGMENTOS);
    const leannLimitado = resultadosLeann.slice(0, MAX_FRAGMENTOS);

    type RecuerdoParaFusion = {
      id: string;
      texto: string;
      titulo?: string;
      ts?: number;
      fuente: "memvid" | "leann";
      alcance: AlcanceMemoria;
      origen: string;
      at: number;
      uri: string;
    } & Partial<Recuerdo>;

    const recuerdosParaFusion: RecuerdoParaFusion[] = [
      ...memvidLimitado.map((fr) => ({
        id: fr.id,
        texto: fr.texto,
        titulo: fr.origen,
        ts: fr.at,
        fuente: "memvid" as const,
        alcance: fr.alcance,
        origen: fr.origen,
        at: fr.at,
        uri: fr.id,
      })),
      ...leannLimitado.map((fr) => ({
        id: fr.id,
        texto: fr.texto,
        ts: fr.at,
        fuente: "leann" as const,
        alcance: fr.alcance,
        origen: fr.origen,
        at: fr.at,
        uri: fr.id,
        titulo: undefined,
      })),
    ];

    const combinado = fundirRecuerdos([recuerdosParaFusion as Recuerdo[]]);

    const memoria = aBloqueMemvid(resultadosMemvid);
    const leann = aBloqueLeann(resultadosLeann);
    const combinadoStr = aBloqueCombinado(combinado);

    let combinadoFinal = combinadoStr;
    if (esModeloNube && combinado.length > 0) {
      const personales = combinado.filter((fr) => fr.alcance === "personal");
      if (personales.length > 0) {
        const fugas = detectarFuga(combinadoStr, personales);
        if (fugas.length > 0) {
          combinadoFinal = "[FUGA DETECTADA] " + combinadoFinal;
        }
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
  const {
    consulta,
    contexto,
    buscar,
    esModeloNube = false,
    timeoutMs = 800,
    memoryScope,
  } = opts;

  if (!memoriaScopeActiva(memoryScope)) return "";

  const actor = contexto.actor;
  const permitidos = alcanceVisiblePara(actor);
  if (permitidos.length === 0) return "";

  const capsulas = capsulasParaContexto(contexto, actor);
  if (capsulas.length === 0) return "";

  const controlador = new AbortController();
  const temporizador = setTimeout(() => controlador.abort(), timeoutMs);

  try {
    const todos: FragmentoMemoria[] = [];
    let caracteresTotales = 0;

    for (const capsula of capsulas) {
      if (todos.length >= MAX_FRAGMENTOS) break;
      if (caracteresTotales >= 1500) break;

      const aciertos = await buscar(capsula.sujeto, consulta, K_POR_CAPSULA);
      if (!aciertos || aciertos.length === 0) continue;

      const fragmentos = aciertos.map((a) => aFragmentoDeMemvid(a, alcanceDe(capsula.sujeto)));
      const filtrados = filtrarParaAlcance(fragmentos, permitidos);

      for (const fr of filtrados) {
        if (todos.length >= MAX_FRAGMENTOS) break;
        if (caracteresTotales + fr.texto.length > 1500) break;
        todos.push(fr);
        caracteresTotales += fr.texto.length;
      }
    }

    if (todos.length === 0) return "";

    let bloque = "RECUERDOS (cápsulas Memvid):\n";
    for (const fr of todos) {
      bloque += `- ${fr.texto}\n`;
    }

    if (esModeloNube) {
      const personales = todos.filter((fr) => fr.alcance === "personal");
      if (personales.length > 0) {
        const fugas = detectarFuga(bloque, personales);
        if (fugas.length > 0) {
          bloque = "[FUGA DETECTADA] " + bloque;
        }
      }
    }

    return bloque.trimEnd();
  } catch {
    return "";
  } finally {
    clearTimeout(temporizador);
  }
}