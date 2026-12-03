// ════════════════════════════════════════════════════════════════════════════
// StarSeed OS — Biblioteca · Puente PURO entre formatos de producción
// audiovisual y las herramientas abiertas de la Protomolécula.
// ----------------------------------------------------------------------------
// Qué es: un catálogo tipado que dice qué herramienta abierta sirve para qué
// formato creativo y en qué superficie del OS se ofrece. Sirve para que las
// superficies (Genesis, PoliGenesis, Lienzo Universal, Pizarras…) sepan qué
// herramienta abierta toca según el formato de lo que se está creando.
//
// Los `id` están ALINEADOS con `src/lib/protomolecula/catalogo-herramientas.ts`
// (fuente de verdad de licencias y versiones) y con las fichas de la Biblioteca
// (`src/lib/library/packages.ts` / `repos-os.ts`).
//
// Módulo PURO: sin red, sin disco, sin `node:*`, sin React. Importable desde el
// cliente y desde una prueba.
// ════════════════════════════════════════════════════════════════════════════

/* ───────────────────────────── Tipos ───────────────────────────── */

/** Superficies creativas del OS donde se ofrece una herramienta. */
export const SUPERFICIES_CREATIVAS = [
  "metagenesis",
  "genesis",
  "poligenesis",
  "protomolecula",
  "lienzo-universal",
  "pizarras",
] as const;
export type SuperficieCreativaOS = (typeof SUPERFICIES_CREATIVAS)[number];

/** Formatos de producción audiovisual que entiende el puente. */
export const FORMATOS_CREATIVOS = [
  "vector",
  "raster",
  "3d",
  "video",
  "timeline",
  "audio",
  "pizarra",
  "color-lut",
] as const;
export type FormatoCreativo = (typeof FORMATOS_CREATIVOS)[number];

/** Una herramienta abierta con los formatos que cubre y las superficies donde vive. */
export interface HerramientaCreativa {
  /** kebab-case, igual que en el catálogo de la Protomolécula. */
  id: string;
  nombre: string;
  formatos: readonly FormatoCreativo[];
  superficies: readonly SuperficieCreativaOS[];
}

/* ───────────────────────────── Datos ───────────────────────────── */

export const HERRAMIENTAS_DISENO_ABIERTO: readonly HerramientaCreativa[] = [
  { id: "inkscape", nombre: "Inkscape", formatos: ["vector"], superficies: ["lienzo-universal", "protomolecula"] },
  { id: "penpot", nombre: "Penpot", formatos: ["vector"], superficies: ["lienzo-universal", "protomolecula", "poligenesis"] },
  { id: "krita", nombre: "Krita", formatos: ["raster"], superficies: ["lienzo-universal", "protomolecula"] },
  { id: "blender", nombre: "Blender", formatos: ["3d"], superficies: ["lienzo-universal", "protomolecula", "metagenesis"] },
  { id: "kdenlive", nombre: "Kdenlive", formatos: ["video", "timeline"], superficies: ["protomolecula", "metagenesis"] },
  { id: "olive", nombre: "Olive", formatos: ["video", "timeline"], superficies: ["protomolecula", "metagenesis"] },
  { id: "natron", nombre: "Natron", formatos: ["video", "color-lut"], superficies: ["protomolecula", "metagenesis"] },
  { id: "opentimelineio", nombre: "OpenTimelineIO", formatos: ["timeline", "video"], superficies: ["protomolecula", "metagenesis"] },
  { id: "hyperframes", nombre: "HyperFrames", formatos: ["video"], superficies: ["protomolecula", "metagenesis"] },
  { id: "ffmpeg", nombre: "FFmpeg", formatos: ["video", "audio", "color-lut"], superficies: ["protomolecula", "metagenesis", "genesis"] },
  { id: "audacity", nombre: "Audacity", formatos: ["audio"], superficies: ["protomolecula", "metagenesis", "genesis"] },
  { id: "tldraw", nombre: "tldraw", formatos: ["pizarra"], superficies: ["pizarras", "poligenesis", "lienzo-universal"] },
  { id: "excalidraw", nombre: "Excalidraw", formatos: ["pizarra"], superficies: ["pizarras", "poligenesis", "lienzo-universal"] },
];

/* ─────────────────────────── Funciones puras ─────────────────────── */

export function herramientasParaSuperficie(
  superficie: SuperficieCreativaOS,
): readonly HerramientaCreativa[] {
  return HERRAMIENTAS_DISENO_ABIERTO.filter((h) => h.superficies.includes(superficie));
}

export function herramientasParaFormato(
  formato: FormatoCreativo,
): readonly HerramientaCreativa[] {
  return HERRAMIENTAS_DISENO_ABIERTO.filter((h) => h.formatos.includes(formato));
}