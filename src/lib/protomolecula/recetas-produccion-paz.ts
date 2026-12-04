// StarSeed OS — Protomolécula · Recetas de producción creativa abierta (módulo puro)
// Módulo PURO: sin red, sin disco, sin `node:*`, sin React. ≤110 líneas. Sin `any`.
// Enlaza herramientas reales de `@/lib/library/puente-herramientas-creativas`.
// Respeta regla §0: 0 nombres personales en pantalla.

import type { HerramientaCreativa, FormatoCreativo, SuperficieCreativaOS } from "@/lib/library/puente-herramientas-creativas";

export type RecetaId =
  | "diseno-vectorial-citas-05"
  | "previsualizacion-3d-04"
  | "montaje-abierto-08";

export interface PasoReceta {
  readonly orden: number;
  readonly herramientaId: string;
  readonly formato: FormatoCreativo;
  readonly descripcion: string;
}

export interface RecetaProduccion {
  readonly id: RecetaId;
  readonly titulo: string;
  readonly proposito: string;
  readonly herramientas: readonly string[];
  readonly pasos: readonly PasoReceta[];
  readonly formatosEntrada: readonly FormatoCreativo[];
  readonly formatosSalida: readonly FormatoCreativo[];
  readonly superficies: readonly SuperficieCreativaOS[];
}

export function obtenerReceta(id: RecetaId): RecetaProduccion | undefined {
  return RECETAS_PRODUCCION.find((r) => r.id === id);
}

export function listarRecetas(): readonly RecetaProduccion[] {
  return RECETAS_PRODUCCION;
}

export function recetasParaSuperficie(superficie: SuperficieCreativaOS): readonly RecetaProduccion[] {
  return RECETAS_PRODUCCION.filter((r) => r.superficies.includes(superficie));
}

export function recetasParaFormato(formato: FormatoCreativo): readonly RecetaProduccion[] {
  return RECETAS_PRODUCCION.filter((r) =>
    r.formatosEntrada.includes(formato) || r.formatosSalida.includes(formato)
  );
}

const RECETAS_PRODUCCION: readonly RecetaProduccion[] = [
  {
    id: "diseno-vectorial-citas-05",
    titulo: "Diseño vectorial y citas 05",
    proposito: "Crear composiciones vectoriales con tipografía y citas, exportables a múltiples formatos",
    herramientas: ["inkscape", "penpot"],
    pasos: [
      { orden: 1, herramientaId: "inkscape", formato: "vector", descripcion: "Dibujo y edición de formas vectoriales base" },
      { orden: 2, herramientaId: "penpot", formato: "vector", descripcion: "Composición tipográfica y ajuste de citas" },
      { orden: 3, herramientaId: "penpot", formato: "pizarra", descripcion: "Revisión colaborativa en pizarra compartida" },
    ],
    formatosEntrada: ["vector"],
    formatosSalida: ["vector", "raster"],
    superficies: ["protomolecula", "lienzo-universal", "pizarras"],
  },
  {
    id: "previsualizacion-3d-04",
    titulo: "Previsualización 3D 04",
    proposito: "Previsualizar escenas 3D con materiales físicos usando Blender y MaterialX",
    herramientas: ["blender", "materialx"],
    pasos: [
      { orden: 1, herramientaId: "blender", formato: "3d", descripcion: "Modelado y composición de la escena base" },
      { orden: 2, herramientaId: "materialx", formato: "3d", descripcion: "Definición de materiales y shaders estándar" },
      { orden: 3, herramientaId: "blender", formato: "video", descripcion: "Render de previsualización animada" },
    ],
    formatosEntrada: ["3d"],
    formatosSalida: ["3d", "video"],
    superficies: ["protomolecula", "lienzo-universal"],
  },
  {
    id: "montaje-abierto-08",
    titulo: "Montaje abierto 08",
    proposito: "Montaje de vídeo no lineal con línea de tiempo abierta y exportación profesional",
    herramientas: ["kdenlive", "opentimelineio", "ffmpeg"],
    pasos: [
      { orden: 1, herramientaId: "kdenlive", formato: "video", descripcion: "Edición no lineal en línea de tiempo multipista" },
      { orden: 2, herramientaId: "opentimelineio", formato: "timeline", descripcion: "Intercambio de línea de tiempo en formato abierto" },
      { orden: 3, herramientaId: "ffmpeg", formato: "video", descripcion: "Transcodificación y exportación final" },
      { orden: 4, herramientaId: "ffmpeg", formato: "color-lut", descripcion: "Aplicación de LUTs de color" },
    ],
    formatosEntrada: ["video", "timeline"],
    formatosSalida: ["video", "audio", "color-lut"],
    superficies: ["protomolecula", "lienzo-universal"],
  },
] as const;