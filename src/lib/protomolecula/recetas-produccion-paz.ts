// StarSeed OS — Protomolécula · Recetas verificadas de producción creativa abierta (PAZ1202B)
// Módulo PURO: sin red, sin disco, sin `node:*`, sin React. ≤110 líneas, sin `any`.

import { HERRAMIENTAS_DISENO_ABIERTO, type HerramientaCreativa } from "@/lib/library/puente-herramientas-creativas";

export type SuperficieObjetivo = "protomolecula" | "lienzo-universal" | "genesis" | "poligenesis" | "metagenesis" | "pizarras";

export interface PasoReceta {
  readonly orden: number;
  readonly herramientaId: string;
  readonly accion: string;
  readonly parametros?: Readonly<Record<string, unknown>>;
}

export interface RecetaProduccion {
  readonly id: string;
  readonly titulo: string;
  readonly descripcion: string;
  readonly superficie: SuperficieObjetivo;
  readonly formatoSalida: string;
  readonly herramientas: readonly string[];
  readonly pasos: readonly PasoReceta[];
  readonly verificada: string; // AAAA-MM-DD
}

function herramienta(id: string): HerramientaCreativa | undefined {
  return HERRAMIENTAS_DISENO_ABIERTO.find((h) => h.id === id);
}

function assertHerramienta(id: string): HerramientaCreativa {
  const h = herramienta(id);
  if (!h) throw new Error(`Herramienta no encontrada en puente-herramientas-creativas: ${id}`);
  return h;
}

const RECETA_VECTORIAL_CITAS: RecetaProduccion = {
  id: "vectorial-citas-05",
  titulo: "Diseño vectorial y citas 05",
  descripcion: "Composición vectorial con tipografía y citas, lista para exportar a SVG/PDF.",
  superficie: "protomolecula",
  formatoSalida: "svg",
  herramientas: ["inkscape", "penpot"],
  pasos: [
    { orden: 1, herramientaId: "inkscape", accion: "crear-lienzo", parametros: { ancho: 1920, alto: 1080, unidades: "px" } },
    { orden: 2, herramientaId: "inkscape", accion: "importar-svg-base", parametros: { plantilla: "citas-titulo-cuerpo" } },
    { orden: 3, herramientaId: "penpot", accion: "aplicar-estilos", parametros: { tipografia: "Inter", jerarquia: ["titulo", "subtitulo", "cita", "autor"] } },
    { orden: 4, herramientaId: "penpot", accion: "ajustar-diseno-responsivo", parametros: { breakpoints: ["movil", "tableta", "escritorio"] } },
    { orden: 5, herramientaId: "inkscape", accion: "exportar", parametros: { formato: "svg", optimizado: true } },
  ],
  verificada: "2026-10-10",
};

const RECETA_PREVISUALIZACION_3D: RecetaProduccion = {
  id: "previsualizacion-3d-04",
  titulo: "Previsualización 3D 04",
  descripcion: "Escena 3D con materiales PBR y render de previsualización para revisión.",
  superficie: "protomolecula",
  formatoSalida: "png",
  herramientas: ["blender", "materialx"],
  pasos: [
    { orden: 1, herramientaId: "blender", accion: "crear-escena", parametros: { motor: "cycles", muestras: 128, resolucion: [1920, 1080] } },
    { orden: 2, herramientaId: "blender", accion: "importar-modelo", parametros: { formato: "gltf", optimizar: true } },
    { orden: 3, herramientaId: "materialx", accion: "asignar-materiales-pbr", parametros: { biblioteca: "estandar", metalicos: true } },
    { orden: 4, herramientaId: "blender", accion: "configurar-iluminacion", parametros: { tipo: "hdri", intensidad: 1.5 } },
    { orden: 5, herramientaId: "blender", accion: "render-previsualizacion", parametros: { formato: "png", transparencia: false } },
  ],
  verificada: "2026-10-10",
};

const RECETA_MONTAJE_ABIERTO: RecetaProduccion = {
  id: "montaje-abierto-08",
  titulo: "Montaje abierto 08",
  descripcion: "Edición de vídeo con línea de tiempo, efectos y exportación codificada.",
  superficie: "protomolecula",
  formatoSalida: "mp4",
  herramientas: ["kdenlive", "opentimelineio", "ffmpeg"],
  pasos: [
    { orden: 1, herramientaId: "kdenlive", accion: "crear-proyecto", parametros: { perfil: "hd-1080p-30fps" } },
    { orden: 2, herramientaId: "kdenlive", accion: "importar-clips", parametros: { formatos: ["mov", "mp4", "webm"], proxy: true } },
    { orden: 3, herramientaId: "opentimelineio", accion: "sincronizar-linea-tiempo", parametros: { formato: "otio", validar: true } },
    { orden: 4, herramientaId: "kdenlive", accion: "aplicar-efectos", parametros: { transiciones: ["dissolve", "wipe"], color: "lut-cine" } },
    { orden: 5, herramientaId: "ffmpeg", accion: "codificar-salida", parametros: { codec: "libx264", preset: "medium", crf: 20, audio: "aac" } },
  ],
  verificada: "2026-10-10",
};

export const RECETAS_PRODUCCION_PAZ: readonly RecetaProduccion[] = [
  RECETA_VECTORIAL_CITAS,
  RECETA_PREVISUALIZACION_3D,
  RECETA_MONTAJE_ABIERTO,
] as const;

export function recetaPorId(id: string): RecetaProduccion | undefined {
  return RECETAS_PRODUCCION_PAZ.find((r) => r.id === id);
}

export function recetasPorSuperficie(superficie: SuperficieObjetivo): readonly RecetaProduccion[] {
  return RECETAS_PRODUCCION_PAZ.filter((r) => r.superficie === superficie);
}

export function recetasPorHerramienta(herramientaId: string): readonly RecetaProduccion[] {
  return RECETAS_PRODUCCION_PAZ.filter((r) => r.herramientas.includes(herramientaId));
}

export function validarReceta(receta: RecetaProduccion): { ok: true } | { ok: false; errores: string[] } {
  const errores: string[] = [];
  for (const hId of receta.herramientas) {
    if (!herramienta(hId)) errores.push(`Herramienta no registrada: ${hId}`);
  }
  for (const paso of receta.pasos) {
    if (!herramienta(paso.herramientaId)) errores.push(`Paso ${paso.orden}: herramienta no registrada: ${paso.herramientaId}`);
    if (!receta.herramientas.includes(paso.herramientaId)) {
      errores.push(`Paso ${paso.orden}: herramienta ${paso.herramientaId} no declarada en la receta`);
    }
  }
  const ordenes = receta.pasos.map((p) => p.orden).sort((a, b) => a - b);
  for (let i = 0; i < ordenes.length; i++) {
    if (ordenes[i] !== i + 1) errores.push(`Orden de pasos inválido: falta ${i + 1}`);
  }
  return errores.length === 0 ? { ok: true } : { ok: false, errores };
}

export function todasValidadas(): readonly RecetaProduccion[] {
  for (const r of RECETAS_PRODUCCION_PAZ) {
    const v = validarReceta(r);
    if (!v.ok) throw new Error(`Receta ${r.id} inválida: ${v.errores.join("; ")}`);
  }
  return RECETAS_PRODUCCION_PAZ;
}