// Tipos puros de la capa personal «Producción StarSeed» (PRO1130E-d3).
// El índice lo sirve la neurona del dueño (Maggabox) por la malla y la
// Biblioteca recibe un resumen sin datos privados. Nada de esto va a Supabase.

import type {
  CategoriaProduccion,
  EstadoProduccion,
  EtapaProduccion,
  FaseProduccion,
  ProduccionStarSeed,
} from "@/lib/library/store";

export type {
  CategoriaProduccion,
  EstadoProduccion,
  EtapaProduccion,
  FaseProduccion,
  ProduccionStarSeed,
};

/** Datos que solo viven en el nodo y jamás salen en el resumen público. */
export type DatoPrivado = {
  rutaMaggabox?: string;
  sha256?: string;
  propietario?: string;
  maggaboxLink?: string;
};

/** Un caso tal y como lo publica `capa.json` en la neurona. */
export type CasoIndice = ProduccionStarSeed & DatoPrivado;

/** Forma tolerante de `capa.json`: puede faltar, venir viejo o incompleto. */
export type CapaJson = {
  version?: number;
  actualizado?: string;
  casos?: unknown;
};

/** Identidad gráfica por categoría; los tonos salen siempre de tokens. */
export type IdentidadCategoria = {
  etiqueta: string;
  icono: string;
  descripcion: string;
};

export const CATEGORIAS: CategoriaProduccion[] = [
  "peliculas",
  "explicativos",
  "redes",
  "identidad",
  "alcance",
  "banco-ideas",
];

export const ETAPAS: EtapaProduccion[] = [
  "00-ficha",
  "01-guion",
  "02-storyboard",
  "03-plan-escenas",
  "04-bocetos-3d",
  "05-referencias",
  "06-assets",
  "07-higgsfield",
  "08-montaje",
  "09-publicacion",
];

export const ETIQUETAS_ETAPA: Record<EtapaProduccion, string> = {
  "00-ficha": "Ficha y plan",
  "01-guion": "Guion",
  "02-storyboard": "Storyboard",
  "03-plan-escenas": "Plan de escenas",
  "04-bocetos-3d": "Bocetos 3D",
  "05-referencias": "Referencias",
  "06-assets": "Assets",
  "07-higgsfield": "Higgsfield",
  "08-montaje": "Montaje y finales",
  "09-publicacion": "Publicación y difusión",
};

export const IDENTIDAD_CATEGORIA: Record<CategoriaProduccion, IdentidadCategoria> = {
  peliculas: { etiqueta: "Películas y ensayos", icono: "Film", descripcion: "Piezas largas y ensayos audiovisuales" },
  explicativos: { etiqueta: "Explicativos del OS", icono: "BookOpen", descripcion: "Vídeos que explican el sistema y la marca" },
  redes: { etiqueta: "Redes y piezas cortas", icono: "Share2", descripcion: "Formatos breves para redes" },
  identidad: { etiqueta: "Identidad y personajes", icono: "UserRound", descripcion: "Símbolo, personajes y mundo" },
  alcance: { etiqueta: "Alcance y comunidad", icono: "Globe", descripcion: "Mensajes, respuestas y comunidad" },
  "banco-ideas": { etiqueta: "Banco de ideas", icono: "Lightbulb", descripcion: "Ideas en espera de convertirse en caso" },
};

/** Rótulo honesto para lo que todavía no existe. */
export const ROTULO_DESARROLLO = "En desarrollo";
