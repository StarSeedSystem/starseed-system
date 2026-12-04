// StarSeed OS — Protomolécula · Recetas de producción creativa abierta (módulo puro)
import type { HerramientaCreativa, FormatoCreativo, SuperficieCreativaOS } from "@/lib/library/puente-herramientas-creativas";
import { HERRAMIENTAS_DISENO_ABIERTO, herramientasParaFormato } from "@/lib/library/puente-herramientas-creativas";

export type RecetaId =
  | "diseno-vectorial-citas-05"
  | "previsualizacion-3d-04"
  | "montaje-abierto-08";

export interface PasoReceta {
  readonly orden: number;
  readonly herramientaId: string;
  readonly formato: FormatoCreativo;
  readonly descripcion: string;
  readonly parametrosSugeridos?: Record<string, unknown>;
}

export interface RecetaProduccion {
  readonly id: RecetaId;
  readonly nombre: string;
  readonly descripcion: string;
  readonly formatoPrincipal: FormatoCreativo;
  readonly superficie: SuperficieCreativaOS;
  readonly pasos: readonly PasoReceta[];
  readonly herramientasIds: readonly string[];
}

function herramienta(id: string): HerramientaCreativa | undefined {
  return HERRAMIENTAS_DISENO_ABIERTO.find((h) => h.id === id);
}

function formatoDe(id: string, fallback: FormatoCreativo): FormatoCreativo {
  const h = herramienta(id);
  return h?.formatos[0] ?? fallback;
}

export const RECETAS_PRODUCCION_PAZ: readonly RecetaProduccion[] = [
  {
    id: "diseno-vectorial-citas-05",
    nombre: "Diseño vectorial y citas 05",
    descripcion: "Ilustración vectorial con tipografía y composición para citas y piezas gráficas.",
    formatoPrincipal: "vector",
    superficie: "protomolecula",
    herramientasIds: ["inkscape", "penpot"],
    pasos: [
      { orden: 1, herramientaId: "inkscape", formato: "vector", descripcion: "Dibujo base y formas vectoriales" },
      { orden: 2, herramientaId: "penpot", formato: "vector", descripcion: "Composición, tipografía y ajustes responsivos" },
      { orden: 3, herramientaId: "penpot", formato: "pizarra", descripcion: "Revisión colaborativa y exportación SVG" },
    ],
  },
  {
    id: "previsualizacion-3d-04",
    nombre: "Previsualización 3D 04",
    descripcion: "Modelado, materiales y render rápido para validar escenas antes de producción final.",
    formatoPrincipal: "3d",
    superficie: "protomolecula",
    herramientasIds: ["blender", "opentimelineio"],
    pasos: [
      { orden: 1, herramientaId: "blender", formato: "3d", descripcion: "Modelado, layout y luces" },
      { orden: 2, herramientaId: "blender", formato: "video", descripcion: "Previsualización animada (viewport render)" },
      { orden: 3, herramientaId: "opentimelineio", formato: "timeline", descripcion: "Secuencia de tomas y notas de edición" },
    ],
  },
  {
    id: "montaje-abierto-08",
    nombre: "Montaje abierto 08",
    descripcion: "Edición de vídeo no lineal con línea de tiempo abierta y exportación estándar.",
    formatoPrincipal: "video",
    superficie: "protomolecula",
    herramientasIds: ["kdenlive", "opentimelineio", "ffmpeg"],
    pasos: [
      { orden: 1, herramientaId: "kdenlive", formato: "video", descripcion: "Montaje en línea de tiempo multipista" },
      { orden: 2, herramientaId: "opentimelineio", formato: "timeline", descripcion: "Intercambio de secuencia (OTIO) entre herramientas" },
      { orden: 3, herramientaId: "ffmpeg", formato: "video", descripcion: "Exportación final y transcodificación" },
      { orden: 4, herramientaId: "ffmpeg", formato: "color-lut", descripcion: "Aplicación de LUT de color si procede" },
    ],
  },
] as const;

export function recetaPorId(id: RecetaId): RecetaProduccion | undefined {
  return RECETAS_PRODUCCION_PAZ.find((r) => r.id === id);
}

export function recetasPorFormato(formato: FormatoCreativo): readonly RecetaProduccion[] {
  return RECETAS_PRODUCCION_PAZ.filter((r) => r.formatoPrincipal === formato);
}

export function recetasPorSuperficie(superficie: SuperficieCreativaOS): readonly RecetaProduccion[] {
  return RECETAS_PRODUCCION_PAZ.filter((r) => r.superficie === superficie);
}

export function validarReceta(receta: RecetaProduccion): { ok: true } | { ok: false; errores: string[] } {
  const errores: string[] = [];
  for (const paso of receta.pasos) {
    const h = herramienta(paso.herramientaId);
    if (!h) {
      errores.push(`Herramienta no encontrada: ${paso.herramientaId}`);
      continue;
    }
    if (!h.formatos.includes(paso.formato)) {
      errores.push(`${h.nombre} no soporta formato ${paso.formato} en paso ${paso.orden}`);
    }
    if (!h.superficies.includes(receta.superficie)) {
      errores.push(`${h.nombre} no disponible en superficie ${receta.superficie}`);
    }
  }
  const idsUnicos = new Set(receta.pasos.map((p) => p.herramientaId));
  if (idsUnicos.size !== receta.herramientasIds.length) {
    errores.push("herramientasIds no coincide con las herramientas usadas en los pasos");
  }
  return errores.length === 0 ? { ok: true } : { ok: false, errores };
}

export function herramientasDeReceta(receta: RecetaProduccion): readonly HerramientaCreativa[] {
  return receta.herramientasIds.map((id) => herramienta(id)).filter((h): h is HerramientaCreativa => h !== undefined);
}