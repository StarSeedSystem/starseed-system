// src/lib/control-directo/capas-modelos.ts

/**
 * Capas de modelos para el control directo de Astraura (Freefall).
 * Define qué modelo atiende cada capa: reflejo, decisor, anclaje, planificador, enjambre.
 * Reutiliza el enrutador y catálogo de modelos de Astraura existentes.
 */

export type TipoCapa = "reflejo" | "decisor" | "anclaje" | "planificador" | "enjambre";

export const tipoCapa = {
  Reflejo: "reflejo" as TipoCapa,
  Decisor: "decisor" as TipoCapa,
  Anclaje: "anclaje" as TipoCapa,
  Planificador: "planificador" as TipoCapa,
  Enjambre: "enjambre" as TipoCapa,
} as const;

export type ModeloReflejo = null;
export type ModeloDecisor = "cactus-needle" | "bitnet-1.58";
export type ModeloAnclaje = "arbol-accesibilidad" | "dom" | "omniparser";
export type ModeloPlanificador =
  | "laya-local"
  | "jev-local"
  | "bonsai-local"
  | "astraura-158-nube"
  | "openrouter-free"
  | "groq-free"
  | "nvidia-nim";
export type ModeloEnjambre = string;

export type ModeloCapa = ModeloReflejo | ModeloDecisor | ModeloAnclaje | ModeloPlanificador | ModeloEnjambre;

export type PrivacidadCapa = "local" | "configurable";

export interface ConfiguracionCapaBase {
  tipo: TipoCapa;
  modelo: ModeloCapa;
  objetivoMs: number;
}

export interface CapaReflejo extends ConfiguracionCapaBase {
  tipo: "reflejo";
  modelo: null;
  objetivoMs: 5;
  ordenesInstantaneas: string[];
}

export interface CapaDecisor extends ConfiguracionCapaBase {
  tipo: "decisor";
  modelo: ModeloDecisor;
  objetivoMs: 100;
  preguntas: string[];
}

export interface CapaAnclaje extends ConfiguracionCapaBase {
  tipo: "anclaje";
  modelo: ModeloAnclaje;
  objetivoMs: 300;
  estrategias: ModeloAnclaje[];
}

export interface CapaPlanificador extends ConfiguracionCapaBase {
  tipo: "planificador";
  modelo: ModeloPlanificador;
  objetivoMs: 1000;
  cadena: EslabonCadena[];
}

export interface EslabonCadena {
  fuente: "local" | "starseed-publico" | "starseed-privado" | "externo-gratis" | "externo-pago";
  modelos: string[];
}

export interface CapaEnjambre extends ConfiguracionCapaBase {
  tipo: "enjambre";
  modelo: ModeloEnjambre;
  objetivoMs: 0;
  maxAgentesParalelos: number;
  permiteAgentesPrestados: boolean;
  soloEquipo: boolean;
}

export type CapaModelo = CapaReflejo | CapaDecisor | CapaAnclaje | CapaPlanificador | CapaEnjambre;

export interface TareaEnjambre {
  id: string;
  subtareas: SubtareaEnjambre[];
  privacidad: "privada" | "ambito" | "publica";
}

export interface SubtareaEnjambre {
  id: string;
  tipo: "reflejo" | "decisor" | "anclaje" | "planificador";
  prioridad: "alta" | "media" | "baja";
}

export interface AgenteDisponible {
  id: string;
  capacidad: "rapido" | "deliberador" | "anclaje" | "planificador";
  modelo: string;
  privacidad: "local" | "cuenta" | "publico";
  libre: boolean;
}

export interface AsignacionEnjambre {
  subtareaId: string;
  agenteId: string;
  tipo: SubtareaEnjambre["tipo"];
}

export interface ResultadoReparto {
  asignaciones: AsignacionEnjambre[];
  sinAsignar: SubtareaEnjambre[];
}

const ORDENES_INSTANTANEAS = [
  "click",
  "type",
  "press",
  "drag",
  "scroll",
  "open",
  "point",
  "inspect",
  "say",
  "done",
] as const;

const PREGUNTAS_DECISOR = ["esParaMi", "yaHecho", "esRiesgoso", "planViejo"] as const;

const ESTRATEGIAS_ANCLAJE: ModeloAnclaje[] = ["arbol-accesibilidad", "dom", "omniparser"];

const CADENA_PLANIFICADOR_POR_DEFECTO: EslabonCadena[] = [
  { fuente: "local", modelos: ["laya", "jev", "bonsai"] },
  { fuente: "starseed-publico", modelos: ["astraura-158-nube"] },
  { fuente: "starseed-privado", modelos: ["astraura-158-nube"] },
  { fuente: "externo-gratis", modelos: ["openrouter-free", "groq-free", "nvidia-nim"] },
];

export function configurarCapa(tipo: TipoCapa, opciones: Partial<CapaModelo> = {}): CapaModelo {
  switch (tipo) {
    case "reflejo": {
      return {
        tipo: "reflejo",
        modelo: null,
        objetivoMs: 5,
        ordenesInstantaneas: [...ORDENES_INSTANTANEAS],
        ...opciones,
      } as CapaReflejo;
    }
    case "decisor": {
      return {
        tipo: "decisor",
        modelo: "cactus-needle",
        objetivoMs: 100,
        preguntas: [...PREGUNTAS_DECISOR],
        ...opciones,
      } as CapaDecisor;
    }
    case "anclaje": {
      return {
        tipo: "anclaje",
        modelo: "arbol-accesibilidad",
        objetivoMs: 300,
        estrategias: [...ESTRATEGIAS_ANCLAJE],
        ...opciones,
      } as CapaAnclaje;
    }
    case "planificador": {
      return {
        tipo: "planificador",
        modelo: "laya-local",
        objetivoMs: 1000,
        cadena: CADENA_PLANIFICADOR_POR_DEFECTO,
        ...opciones,
      } as CapaPlanificador;
    }
    case "enjambre": {
      return {
        tipo: "enjambre",
        modelo: "enjambre",
        objetivoMs: 0,
        maxAgentesParalelos: 5,
        permiteAgentesPrestados: true,
        soloEquipo: false,
        ...opciones,
      } as CapaEnjambre;
    }
    default: {
      const _exhaustive: never = tipo;
      throw new Error(`Tipo de capa desconocido: ${_exhaustive}`);
    }
  }
}

export function obtenerModeloParaCapa(capa: CapaModelo): ModeloCapa {
  return capa.modelo;
}

export function tipoPrivacidadCapa(tipo: TipoCapa): PrivacidadCapa {
  switch (tipo) {
    case "reflejo":
    case "decisor":
    case "anclaje":
      return "local";
    case "planificador":
    case "enjambre":
      return "configurable";
    default: {
      const _exhaustive: never = tipo;
      throw new Error(`Tipo de capa desconocido: ${_exhaustive}`);
    }
  }
}

function capacidadRequerida(tipo: SubtareaEnjambre["tipo"]): AgenteDisponible["capacidad"] {
  switch (tipo) {
    case "reflejo":
      return "rapido";
    case "decisor":
      return "deliberador";
    case "anclaje":
      return "anclaje";
    case "planificador":
      return "planificador";
    default: {
      const _exhaustive: never = tipo;
      throw new Error(`Tipo de subtarea desconocido: ${_exhaustive}`);
    }
  }
}

function permitePrivacidad(agente: AgenteDisponible, privacidadTarea: TareaEnjambre["privacidad"], soloEquipo: boolean): boolean {
  if (soloEquipo && agente.privacidad !== "local") return false;
  if (privacidadTarea === "privada" && agente.privacidad === "publico") return false;
  return true;
}

export function repartirEnjambre(
  tarea: TareaEnjambre,
  agentes: AgenteDisponible[],
  opciones: { soloEquipo: boolean } = { soloEquipo: false }
): ResultadoReparto {
  const asignaciones: AsignacionEnjambre[] = [];
  const sinAsignar: SubtareaEnjambre[] = [];
  const agentesUsados = new Set<string>();

  for (const subtarea of tarea.subtareas) {
    const capacidadNecesaria = capacidadRequerida(subtarea.tipo);
    const candidatos = agentes.filter(
      (a) =>
        a.libre &&
        !agentesUsados.has(a.id) &&
        a.capacidad === capacidadNecesaria &&
        permitePrivacidad(a, tarea.privacidad, opciones.soloEquipo)
    );

    if (candidatos.length > 0) {
      const elegido = candidatos[0];
      asignaciones.push({
        subtareaId: subtarea.id,
        agenteId: elegido.id,
        tipo: subtarea.tipo,
      });
      agentesUsados.add(elegido.id);
    } else {
      sinAsignar.push(subtarea);
    }
  }

  return { asignaciones, sinAsignar };
}