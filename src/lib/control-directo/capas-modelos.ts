// src/lib/control-directo/capas-modelos.ts

/**
 * Capas de modelos para el control directo de Astraura (Freefall).
 * Define qué modelo atiende cada capa: reflejo, decisor, anclaje, planificador, enjambre.
 * Los motores reales viven en `decisor.ts` (Needle, BitNet, Jev/Laya, local) y `planificador.ts`
 * (locales → servidores StarSeed → gratis → pago por el enrutador de Astraura). Aquí quedan la
 * descripción de cada capa, la medida de latencia contra su objetivo y el enganche del enjambre.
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
export type ModeloDecisor = "cactus-needle" | "bitnet-1.58" | "jev" | "local";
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

/** Las siete preguntas de Freefall (ver `decisor-tipos.ts`). */
const PREGUNTAS_DECISOR = [
  "addressed_to_agent",
  "target",
  "step_done",
  "risk",
  "needs_replan",
  "intent_complete",
  "check",
] as const;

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

// ── Latencia por capa ─────────────────────────────────────────────────────────────────────────

/** Objetivo de cada capa en ms: reflejo < 5, decisor local < 100, anclaje < 300, primera línea del planificador < 1000. */
export const OBJETIVOS_MS: Readonly<Record<Exclude<TipoCapa, "enjambre">, number>> = {
  reflejo: 5,
  decisor: 100,
  anclaje: 300,
  planificador: 1000,
};

export interface MedidaCapa {
  capa: Exclude<TipoCapa, "enjambre">;
  ms: number;
  objetivoMs: number;
  /** `ms` dentro del objetivo. */
  cumple: boolean;
  /** Qué se midió («bitnet», «primera línea de ollama:qwen3-vl»…). */
  detalle?: string;
  /** Si el objetivo aplica (el decisor < 100 ms solo se exige a los motores locales). */
  aplica: boolean;
}

export interface ResumenCapa {
  capa: MedidaCapa["capa"];
  medidas: number;
  medianaMs: number;
  maximoMs: number;
  objetivoMs: number;
  /** Medidas que aplican y cumplen / medidas que aplican. */
  cumplen: number;
  aplican: number;
}

/** Registro de latencias de una sesión, comparadas con el objetivo de cada capa. Puro: el reloj lo pone quien mide. */
export class MedidorCapas {
  readonly medidas: MedidaCapa[] = [];

  registrar(capa: MedidaCapa["capa"], ms: number, detalle?: string, aplica = true): MedidaCapa {
    const objetivoMs = OBJETIVOS_MS[capa];
    const m: MedidaCapa = { capa, ms, objetivoMs, cumple: ms < objetivoMs, aplica, ...(detalle ? { detalle } : {}) };
    this.medidas.push(m);
    return m;
  }

  resumen(): ResumenCapa[] {
    const capas = [...new Set(this.medidas.map((m) => m.capa))];
    return capas.map((capa) => {
      const ms = this.medidas.filter((m) => m.capa === capa);
      const orden = ms.map((m) => m.ms).sort((a, b) => a - b);
      const mitad = Math.floor(orden.length / 2);
      const mediana = orden.length % 2 ? orden[mitad] : (orden[mitad - 1] + orden[mitad]) / 2;
      const aplican = ms.filter((m) => m.aplica);
      return {
        capa,
        medidas: ms.length,
        medianaMs: mediana,
        maximoMs: orden[orden.length - 1],
        objetivoMs: OBJETIVOS_MS[capa],
        cumplen: aplican.filter((m) => m.cumple).length,
        aplican: aplican.length,
      };
    });
  }
}

// ── Enganche del enjambre ─────────────────────────────────────────────────────────────────────

/** Por qué el enjambre no reparte: dicho tal cual, sin fingir. */
export interface EnjambreNoDisponible {
  disponible: false;
  motivo: string;
}

/**
 * Lo que necesita el control directo para repartir una tarea entre varios agentes (propios o
 * prestados por la malla). La malla todavía no presta agentes al control directo: hasta entonces
 * se usa `enjambreNoDisponible`, que lo dice, y la sesión sigue con un solo agente.
 */
export interface RepartidorEnjambre {
  /** Agentes libres ahora mismo, o el motivo de que no haya reparto. */
  agentes(): Promise<AgenteDisponible[] | EnjambreNoDisponible>;
  repartir(tarea: TareaEnjambre, opciones?: { soloEquipo: boolean }): Promise<ResultadoReparto | EnjambreNoDisponible>;
}

export const MOTIVO_ENJAMBRE_NO_DISPONIBLE =
  "Todavía no: la malla aún no presta agentes al control directo; la tarea sigue con un solo agente.";

/** El repartidor honesto mientras la malla no preste agentes. */
export const enjambreNoDisponible: RepartidorEnjambre = {
  async agentes() {
    return { disponible: false, motivo: MOTIVO_ENJAMBRE_NO_DISPONIBLE };
  },
  async repartir() {
    return { disponible: false, motivo: MOTIVO_ENJAMBRE_NO_DISPONIBLE };
  },
};

/** Un repartidor sobre una lista de agentes conocida (los propios de la neurona), con `repartirEnjambre`. */
export function repartidorLocal(fuente: () => Promise<AgenteDisponible[]>): RepartidorEnjambre {
  return {
    agentes: fuente,
    async repartir(tarea, opciones) {
      return repartirEnjambre(tarea, await fuente(), opciones);
    },
  };
}
