// Tipos del catálogo comparativo de modelos locales (MOD1110A · 2026-11-10).
// Contrato: architecture/modelos-recomendados.md. Módulo PURO: sin red, sin disco, sin DOM.

/** Formato de cuantización del modelo. */
export type Cuantizacion =
  | "Q2_0"
  | "PTQ1_0"
  | "PQ2_0"
  | "mlx-2bit"
  | "gguf-Q2_0"
  | "gguf-PTQ1_0"
  | "gguf-Q4_K_M"
  | "onnx";

/** Con qué se ejecuta de verdad un modelo en una neurona. */
export type RuntimeLocal =
  | "ollama"
  | "llama-cpp"
  | "bitnet-cpp"
  | "needle-nativo"
  | "needle-wasm"
  | "webgpu"
  | "colibri"
  | "mlx";

/** Casos de uso en términos de StarSeed. */
export type CasoUso =
  | "conversacion"
  | "codigo-agentes"
  | "archivos-privados"
  | "voz"
  | "vision"
  | "bots-dots"
  | "capas-conciencia"
  | "segundo-plano";

export const CASOS: readonly CasoUso[] = [
  "conversacion",
  "codigo-agentes",
  "archivos-privados",
  "voz",
  "vision",
  "bots-dots",
  "capas-conciencia",
  "segundo-plano",
];

export const ETIQUETA_CASO: Record<CasoUso, string> = {
  conversacion: "Conversación",
  "codigo-agentes": "Código y agentes",
  "archivos-privados": "Archivos privados",
  voz: "Voz",
  vision: "Visión",
  "bots-dots": "Bots y dots",
  "capas-conciencia": "Capas de conciencia",
  "segundo-plano": "Trabajo en segundo plano",
};

export type ClaseModelo = "normal" | "abliterated";

/** estandar = build normal del editor (Ollama); capa-158 y needle = las capas propias de Astraura. */
export type TipoModelo = "estandar" | "capa-158" | "needle";

/**
 * comprobado = sus datos se contrastaron con la fuente viva en `comprobado`;
 * sin-comprobar = no se pudo contrastar (NUNCA se recomienda);
 * candidato = apareció en una revisión y aún no se ha contrastado todo (NUNCA se recomienda);
 * sugerido = propuesto automáticamente para neuronas que lo soporten, requiere aprobación de Maggasukha para descargarse.
 */
export type EstadoModelo = "comprobado" | "sin-comprobar" | "candidato" | "sugerido";

/** Puntuación comparable del Epoch Capabilities Index, con su fecha y su origen. */
export interface Puntuacion {
  eci: number;
  /** Fecha de publicación del modelo medido (YYYY-MM-DD). */
  fecha: string;
  /** Nombre exacto con el que Epoch lo lista. */
  nombreEpoch: string;
  fuente: string;
  /** Día en que se contrastó contra Epoch (YYYY-MM-DD). */
  comprobado: string;
}

export interface ModeloLocal {
  /** Etiqueta de Ollama («qwen3.5:9b») o id de la capa («ternary-bonsai-4b»). */
  id: string;
  etiqueta: string;
  familia: string;
  editor: string;
  /**
   * normal = build del editor. abliterated = variante de la comunidad a la que un tercero le quitó los rechazos
   * («Variantes sin filtros», MOD1110B): opcional, apagada por defecto, nunca automática ni compartida.
   */
  clase: ClaseModelo;
  tipo: TipoModelo;
  /** Capa de Astraura a la que pertenece (reflejo, palabra, razon…), si es una capa. */
  papel?: string;
  runtimes: RuntimeLocal[];
  /** Build solo para Apple silicon (MLX). */
  soloApple?: boolean;
  /** Modelo preferente en recomendaciones locales para las neuronas que lo soporten. */
  preferente?: boolean;
  descargaGb: number;
  /** Contexto en miles de tokens. */
  contextoK: number | null;
  herramientas: boolean;
  vision: boolean;
  razonamiento: boolean;
  licencia: string | null;
  puntuacion: Puntuacion | null;
  /** Nombre en Epoch para refrescar la puntuación cada día. */
  eciNombre?: string;
  /** Memoria declarada por el catálogo de capas (GB); si falta se estima con la regla de requisitos.ts. */
  memoriaMinGb?: number;
  memoriaComodaGb?: number;
  estado: EstadoModelo;
  /** Día de la última comprobación contra la fuente (YYYY-MM-DD) o null. */
  comprobado: string | null;
  fuentes: string[];
  nota?: string;
  /** Solo `abliterated`: quién la publica en Ollama (cuenta de la comunidad, NO el editor del modelo base). */
  publicador?: string;
  /** Solo `abliterated`: id del modelo normal del que deriva; de él sale la puntuación «de la base». */
  baseId?: string;
  /** Estado de actualización del detector de prism-ml (2026-11-04). */
  actualizado?: boolean;
  /** Formato de cuantización explícita (Q2_0, PTQ1_0, mlx-2bit, etc.). */
  cuantizacion?: Cuantizacion;
  /** URL del archivo mmproj para visión (solo para modelos con visión). */
  mmprojUrl?: string;
  /** Si debe instalarse por defecto en versiones instalables (con consentimiento). */
  instalarPorDefecto?: boolean;
  /** Tamaño estimado para mostrar al usuario antes de instalar (bytes). */
  tamanoBytes?: number;
  /** Motivo para que el usuario acepte la instalación. */
  motivoInstalacion?: string;
}

/** Un punto de la frontera: el mejor modelo cerrado conocido en esa fecha. */
export interface PuntoFrontera {
  fecha: string;
  eci: number;
  modelo: string;
}

export interface CatalogoModelos {
  esquema: 1;
  /** Última vez que se tocó el catálogo (YYYY-MM-DD). */
  actualizado: string;
  /** Última revisión completa contra las fuentes vivas (YYYY-MM-DD) o null. */
  revisado: string | null;
  modelos: ModeloLocal[];
  frontera: PuntoFrontera[];
  /** Familias de la biblioteca de Ollama que ya se vieron (no se vuelven a avisar). */
  familiasVistas: string[];
}

/** Familia de chip. */
export type FamiliaChip = "apple-silicon" | "nvidia" | "amd" | "cpu" | "android-soc";

export type Veredicto = "recomendado" | "justo" | "no-cabe" | "falta-disco";

export const ETIQUETA_VEREDICTO: Record<Veredicto, string> = {
  recomendado: "Recomendado",
  justo: "Cabe justo: irá lento",
  "no-cabe": "No cabe en esta neurona",
  "falta-disco": "Falta disco",
};

export type MotivoEncaje =
  | "ok"
  | "memoria-justa"
  | "memoria-insuficiente"
  | "sin-runtime"
  | "solo-apple"
  | "sin-gpu"
  | "bateria"
  | "disco";

export type { PerfilNeurona, EntradaPerfilNeurona } from "./perfil-neurona";
