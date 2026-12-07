// StarSeed OS — Biblioteca · Puente puro entre superficies y formatos creativos
// Módulo PURO: sin red, sin disco, sin `node:*`, sin React. ≤115 líneas.
// Alinea IDs con `src/lib/protomolecula/catalogo-herramientas.ts` y `src/lib/library/packages.ts`.

export type SuperficieCreativaOS = "metagenesis" | "genesis" | "poligenesis" | "protomolecula" | "lienzo-universal" | "pizarras";
export type FormatoCreativo = "vector" | "raster" | "3d" | "video" | "timeline" | "audio" | "pizarra" | "color-lut";

export interface HerramientaCreativa {
  readonly id: string;
  readonly nombre: string;
  readonly formatos: readonly FormatoCreativo[];
  readonly superficies: readonly SuperficieCreativaOS[];
}

export const HERRAMIENTAS_DISENO_ABIERTO: readonly HerramientaCreativa[] = [
  { id: "inkscape", nombre: "Inkscape", formatos: ["vector"], superficies: ["metagenesis", "genesis", "poligenesis", "protomolecula", "lienzo-universal"] },
  { id: "penpot", nombre: "Penpot", formatos: ["vector", "pizarra"], superficies: ["genesis", "poligenesis", "protomolecula", "lienzo-universal", "pizarras"] },
  { id: "krita", nombre: "Krita", formatos: ["raster"], superficies: ["metagenesis", "genesis", "protomolecula"] },
  { id: "blender", nombre: "Blender", formatos: ["3d", "video"], superficies: ["metagenesis", "genesis", "protomolecula", "lienzo-universal"] },
  { id: "kdenlive", nombre: "Kdenlive", formatos: ["video", "timeline"], superficies: ["metagenesis", "protomolecula", "lienzo-universal"] },
  { id: "olive", nombre: "Olive", formatos: ["video"], superficies: ["metagenesis", "protomolecula", "lienzo-universal"] },
  { id: "natron", nombre: "Natron", formatos: ["video"], superficies: ["metagenesis", "protomolecula", "lienzo-universal"] },
  { id: "opentimelineio", nombre: "OpenTimelineIO", formatos: ["timeline"], superficies: ["metagenesis", "protomolecula"] },
  { id: "hyperframes", nombre: "HyperFrames", formatos: ["video", "timeline"], superficies: ["metagenesis", "genesis", "protomolecula", "lienzo-universal"] },
  { id: "ffmpeg", nombre: "FFmpeg", formatos: ["video", "audio", "color-lut"], superficies: ["metagenesis", "protomolecula", "lienzo-universal"] },
  { id: "audacity", nombre: "Audacity", formatos: ["audio"], superficies: ["metagenesis", "protomolecula"] },
  { id: "tldraw", nombre: "tldraw", formatos: ["pizarra"], superficies: ["genesis", "poligenesis", "protomolecula", "pizarras"] },
  { id: "excalidraw", nombre: "Excalidraw", formatos: ["pizarra"], superficies: ["genesis", "poligenesis", "protomolecula", "pizarras"] },
  // Arsenal audiovisual 1205 (architecture/arsenal-audiovisual-1205.md §3).
  // El id es el de la ficha `lib-*` sin el prefijo `lib-`, y coincide con `catalogo-herramientas.ts`.
  { id: "manim", nombre: "Manim", formatos: ["video"], superficies: ["metagenesis", "protomolecula", "lienzo-universal"] },
  { id: "librosa", nombre: "librosa", formatos: ["audio", "timeline"], superficies: ["metagenesis", "protomolecula", "lienzo-universal"] },
  { id: "pixelfx", nombre: "pixelfx", formatos: ["raster", "video"], superficies: ["metagenesis", "protomolecula", "lienzo-universal"] },
  { id: "lemo-opuscar", nombre: "Lemo-Opuscar", formatos: ["video"], superficies: ["metagenesis", "protomolecula", "lienzo-universal"] },
  { id: "video-shotcraft", nombre: "Video ShotCraft", formatos: ["video", "timeline"], superficies: ["metagenesis", "protomolecula", "lienzo-universal"] },
  { id: "blender-mcp", nombre: "MCP for Blender", formatos: ["3d"], superficies: ["metagenesis", "protomolecula", "lienzo-universal"] },
  { id: "react-three-rapier", nombre: "React Three Rapier", formatos: ["3d"], superficies: ["protomolecula", "lienzo-universal"] },
  { id: "openscreen", nombre: "OpenScreen", formatos: ["video"], superficies: ["metagenesis", "protomolecula", "lienzo-universal"] },
  { id: "robust-video-matting", nombre: "Robust Video Matting", formatos: ["video"], superficies: ["metagenesis", "protomolecula", "lienzo-universal"] },
  { id: "ace-step", nombre: "ACE-Step 1.5", formatos: ["audio"], superficies: ["metagenesis", "protomolecula", "lienzo-universal"] },
] as const;

export function herramientasParaSuperficie(superficie: SuperficieCreativaOS): readonly HerramientaCreativa[] {
  return HERRAMIENTAS_DISENO_ABIERTO.filter((h) => h.superficies.includes(superficie));
}

export function herramientasParaFormato(formato: FormatoCreativo): readonly HerramientaCreativa[] {
  return HERRAMIENTAS_DISENO_ABIERTO.filter((h) => h.formatos.includes(formato));
}