"use client";

/**
 * Producción StarSeed — Capa personal local-first
 * Estructura portada desde ~/.starseed/canal/{estructura.json, expedientes.json}
 * Sin datos privados; la neurona del dueño sirve el índice vía malla.
 */

export type CategoriaProduccion =
  | "0-indice-tablero"
  | "1-peliculas-ensayos"
  | "2-explicativos-os-marca"
  | "3-redes-piezas-cortas"
  | "4-identidad-personajes"
  | "5-alcance-comunidad"
  | "6-banco-ideas";

export type EtapaProduccion =
  | "00-ficha-plan"
  | "01-guion"
  | "02-storyboard"
  | "03-plan-escenas"
  | "04-bocetos-blender"
  | "05-referencias"
  | "06-assets"
  | "07-higgsfield"
  | "08-montaje-finales"
  | "09-publicacion-difusion"
  | "01-investigacion-canal"
  | "02-mensajes"
  | "03-respuestas-seguimiento";

export type EstadoCaso = "✅" | "🟡" | "🔄" | "⏸" | "en-desarrollo";

export interface CasoProduccion {
  id: string;
  numero: number;
  nombre: string;
  categoria: CategoriaProduccion;
  fase: number;
  estado: EstadoCaso;
  siguientePaso: string;
  hay: string[];
  falta: string[];
  historial: string[];
  drive: {
    carpetaId: string;
    url: string;
  };
  maggabox: {
    ruta: string;
  };
  higgsfield: {
    proyectoId: string;
    carpetaId: string;
  };
  ficha: {
    existe: boolean;
    url?: string;
  };
  guion: {
    existe: boolean;
    url?: string;
  };
  indice: {
    existe: boolean;
    url?: string;
  };
}

export interface ProyectoProduccion {
  id: string;
  numero: number;
  nombre: string;
  categoria: CategoriaProduccion;
  casos: CasoProduccion[];
}

export interface CategoriaConProyectos {
  id: CategoriaProduccion;
  label: string;
  icon: string;
  descripcion: string;
  proyectos: ProyectoProduccion[];
}

export interface CapaProduccionIndex {
  version: string;
  actualizado: string;
  categorias: CategoriaConProyectos[];
  resumenCasos: ResumenCaso[];
}

export interface ResumenCaso {
  id: string;
  numero: number;
  nombre: string;
  categoria: CategoriaProduccion;
  fase: number;
  estado: EstadoCaso;
  siguientePaso: string;
  driveUrl: string;
  maggaboxRuta: string;
  higgsfieldProyectoId: string;
  fichaExiste: boolean;
  guionExiste: boolean;
}

export const CATEGORIAS_PRODUCCION: { id: CategoriaProduccion; label: string; icon: string; descripcion: string }[] = [
  { id: "0-indice-tablero", label: "0 · Índice y tablero", icon: "LayoutDashboard", descripcion: "Tablero maestro, mapa visual e índice de todos los proyectos" },
  { id: "1-peliculas-ensayos", label: "1 · Películas y ensayos", icon: "Film", descripcion: "Largometrajes y piezas de autor con desarrollo narrativo completo" },
  { id: "2-explicativos-os-marca", label: "2 · Explicativos del OS y la marca", icon: "BookOpen", descripcion: "Vídeos que explican StarSeed OS, su identidad y funcionamiento" },
  { id: "3-redes-piezas-cortas", label: "3 · Redes y piezas cortas", icon: "Share2", descripcion: "Contenido para redes sociales: Reels, Shorts, TikToks, hilos" },
  { id: "4-identidad-personajes", label: "4 · Identidad y personajes", icon: "Users", descripcion: "Diseño de personajes, arquetipos y universo visual de la marca" },
  { id: "5-alcance-comunidad", label: "5 · Alcance y comunidad", icon: "MessageSquare", descripcion: "Estrategia de crecimiento, comunidad y comunicación directa" },
  { id: "6-banco-ideas", label: "6 · Banco de ideas", icon: "Lightbulb", descripcion: "Ideas en bruto esperando desarrollo o aprobación" },
];

export const ETAPAS_PROYECTO: { id: EtapaProduccion; label: string; orden: number }[] = [
  { id: "00-ficha-plan", label: "00 Ficha y plan", orden: 0 },
  { id: "01-guion", label: "01 Guion", orden: 1 },
  { id: "02-storyboard", label: "02 Storyboard", orden: 2 },
  { id: "03-plan-escenas", label: "03 Plan de escenas", orden: 3 },
  { id: "04-bocetos-blender", label: "04 Bocetos Blender", orden: 4 },
  { id: "05-referencias", label: "05 Referencias", orden: 5 },
  { id: "06-assets", label: "06 Assets", orden: 6 },
  { id: "07-higgsfield", label: "07 Higgsfield", orden: 7 },
  { id: "08-montaje-finales", label: "08 Montaje y finales", orden: 8 },
  { id: "09-publicacion-difusion", label: "09 Publicación y difusión", orden: 9 },
];

export const ETAPAS_ALCANCE: { id: EtapaProduccion; label: string; orden: number }[] = [
  { id: "00-ficha-plan", label: "00 Ficha y plan", orden: 0 },
  { id: "01-investigacion-canal", label: "01 Investigación del canal", orden: 1 },
  { id: "02-mensajes", label: "02 Mensajes", orden: 2 },
  { id: "03-respuestas-seguimiento", label: "03 Respuestas y seguimiento", orden: 3 },
];

export function getEtapasParaCategoria(categoria: CategoriaProduccion): { id: EtapaProduccion; label: string; orden: number }[] {
  if (categoria === "5-alcance-comunidad") return ETAPAS_ALCANCE;
  return ETAPAS_PROYECTO;
}

export function estadoOrden(estado: EstadoCaso): number {
  const orden: Record<EstadoCaso, number> = {
    "✅": 0,
    "🔄": 1,
    "🟡": 2,
    "⏸": 3,
    "en-desarrollo": 4,
  };
  return orden[estado] ?? 4;
}

export function faseLabel(fase: number): string {
  return `Fase ${fase}/5`;
}

export function barraFase(fase: number): string {
  const llena = "█".repeat(fase);
  const vacia = "░".repeat(5 - fase);
  return `[${llena}${vacia}]`;
}