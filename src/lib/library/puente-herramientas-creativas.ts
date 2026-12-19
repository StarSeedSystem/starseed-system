// StarSeed OS — Biblioteca · Puente puro entre superficies y formatos creativos
// Módulo PURO: sin red, sin disco, sin `node:*`, sin React. ≤120 líneas.
// Alinea IDs con `src/lib/protomolecula/catalogo-herramientas.ts`, `src/lib/library/packages.ts`
// y `src/lib/creacion/herramientas-nativas.ts`.

import type { AreaCentroCreacion, ModoAperturaNativa } from "@/lib/creacion/herramientas-nativas";

export type SuperficieCreativaOS = "metagenesis" | "genesis" | "poligenesis" | "protomolecula" | "lienzo-universal" | "pizarras";
export type FormatoCreativo = "vector" | "raster" | "3d" | "video" | "timeline" | "audio" | "pizarra" | "color-lut";

export interface HerramientaCreativa {
  readonly id: string;
  readonly nombre: string;
  readonly formatos: readonly FormatoCreativo[];
  readonly superficies: readonly SuperficieCreativaOS[];
  readonly area: AreaCentroCreacion;
  readonly modoApertura: ModoAperturaNativa;
}

export const HERRAMIENTAS_DISENO_ABIERTO: readonly HerramientaCreativa[] = [
  { id: "inkscape", nombre: "Inkscape", formatos: ["vector"], superficies: ["metagenesis", "genesis", "poligenesis", "protomolecula", "lienzo-universal"], area: "diseno", modoApertura: "web-incrustada" },
  { id: "penpot", nombre: "Penpot", formatos: ["vector", "pizarra"], superficies: ["genesis", "poligenesis", "protomolecula", "lienzo-universal", "pizarras"], area: "diseno", modoApertura: "web-incrustada" },
  { id: "krita", nombre: "Krita", formatos: ["raster"], superficies: ["metagenesis", "genesis", "protomolecula"], area: "foto", modoApertura: "lanzador-nativo" },
  { id: "blender", nombre: "Blender", formatos: ["3d", "video"], superficies: ["metagenesis", "genesis", "protomolecula", "lienzo-universal"], area: "3d", modoApertura: "lanzador-nativo" },
  { id: "kdenlive", nombre: "Kdenlive", formatos: ["video", "timeline"], superficies: ["metagenesis", "protomolecula", "lienzo-universal"], area: "video", modoApertura: "lanzador-nativo" },
  { id: "olive", nombre: "Olive", formatos: ["video"], superficies: ["metagenesis", "protomolecula", "lienzo-universal"], area: "video", modoApertura: "lanzador-nativo" },
  { id: "natron", nombre: "Natron", formatos: ["video"], superficies: ["metagenesis", "protomolecula", "lienzo-universal"], area: "video", modoApertura: "lanzador-nativo" },
  { id: "opentimelineio", nombre: "OpenTimelineIO", formatos: ["timeline"], superficies: ["metagenesis", "protomolecula"], area: "video", modoApertura: "cli-servidor" },
  { id: "hyperframes", nombre: "HyperFrames", formatos: ["video", "timeline"], superficies: ["metagenesis", "genesis", "protomolecula", "lienzo-universal"], area: "video", modoApertura: "cli-servidor" },
  { id: "ffmpeg", nombre: "FFmpeg", formatos: ["video", "audio", "color-lut"], superficies: ["metagenesis", "protomolecula", "lienzo-universal"], area: "video", modoApertura: "cli-servidor" },
  { id: "audacity", nombre: "Audacity", formatos: ["audio"], superficies: ["metagenesis", "protomolecula"], area: "audio", modoApertura: "lanzador-nativo" },
  { id: "tldraw", nombre: "tldraw", formatos: ["pizarra"], superficies: ["genesis", "poligenesis", "protomolecula", "pizarras"], area: "pizarras", modoApertura: "web-incrustada" },
  { id: "excalidraw", nombre: "Excalidraw", formatos: ["pizarra"], superficies: ["genesis", "poligenesis", "protomolecula", "pizarras"], area: "pizarras", modoApertura: "web-incrustada" },
  // Arsenal 1205 (architecture/arsenal-audiovisual-1205.md §3).
  { id: "manim", nombre: "Manim", formatos: ["video"], superficies: ["metagenesis", "protomolecula", "lienzo-universal"], area: "video", modoApertura: "cli-servidor" },
  { id: "librosa", nombre: "librosa", formatos: ["audio", "timeline"], superficies: ["protomolecula"], area: "audio", modoApertura: "cli-servidor" },
  { id: "pixelfx", nombre: "pixelfx", formatos: ["raster", "video"], superficies: ["protomolecula"], area: "video", modoApertura: "cli-servidor" },
  { id: "lemo-opuscar", nombre: "Lemo-Opuscar", formatos: ["video"], superficies: ["protomolecula"], area: "video", modoApertura: "cli-servidor" },
  { id: "video-shotcraft", nombre: "Video ShotCraft", formatos: ["video", "timeline"], superficies: ["protomolecula"], area: "video", modoApertura: "cli-servidor" },
  { id: "blender-mcp", nombre: "MCP for Blender", formatos: ["3d"], superficies: ["protomolecula"], area: "3d", modoApertura: "cli-servidor" },
  { id: "react-three-rapier", nombre: "React Three Rapier", formatos: ["3d"], superficies: ["lienzo-universal", "protomolecula"], area: "3d", modoApertura: "web-incrustada" },
  { id: "openscreen", nombre: "OpenScreen", formatos: ["video"], superficies: ["protomolecula"], area: "video", modoApertura: "cli-servidor" },
  { id: "rvm", nombre: "Robust Video Matting", formatos: ["video"], superficies: ["protomolecula"], area: "video", modoApertura: "cli-servidor" },
  { id: "ace-step", nombre: "ACE-Step", formatos: ["audio"], superficies: ["protomolecula"], area: "audio", modoApertura: "cli-servidor" },
] as const;

export function herramientasParaSuperficie(superficie: SuperficieCreativaOS): readonly HerramientaCreativa[] {
  return HERRAMIENTAS_DISENO_ABIERTO.filter((h) => h.superficies.includes(superficie));
}

export function herramientasParaFormato(formato: FormatoCreativo): readonly HerramientaCreativa[] {
  return HERRAMIENTAS_DISENO_ABIERTO.filter((h) => h.formatos.includes(formato));
}

export function herramientasPorArea(area: AreaCentroCreacion): readonly HerramientaCreativa[] {
  return HERRAMIENTAS_DISENO_ABIERTO.filter((h) => h.area === area);
}

export function herramientasPorModoApertura(modo: ModoAperturaNativa): readonly HerramientaCreativa[] {
  return HERRAMIENTAS_DISENO_ABIERTO.filter((h) => h.modoApertura === modo);
}