// StarSeed OS — Biblioteca · Mapeo de etapas de producción a herramientas abiertas
// Módulo PURO: sin red, sin disco, sin `node:*`, sin React. ≤80 líneas.

import type { FormatoCreativo } from "./puente-herramientas-creativas";

export type EtapaProduccion =
  | "04 Bocetos"
  | "05 Referencias"
  | "06 Assets"
  | "07 Higgsfield"
  | "08 Montaje"
  | "09 Difusión";

export const ETAPAS_PRODUCCION: readonly EtapaProduccion[] = [
  "04 Bocetos",
  "05 Referencias",
  "06 Assets",
  "07 Higgsfield",
  "08 Montaje",
  "09 Difusión",
] as const;

const FORMATOS_POR_ETAPA: Record<EtapaProduccion, readonly FormatoCreativo[]> = {
  "04 Bocetos": ["3d", "vector", "raster"],
  "05 Referencias": ["vector", "raster"],
  "06 Assets": ["raster", "3d", "audio", "vector"],
  "07 Higgsfield": ["video", "3d"],
  "08 Montaje": ["video", "timeline"],
  "09 Difusión": ["video", "audio", "color-lut"],
};

export function formatosParaEtapa(etapa: EtapaProduccion): readonly FormatoCreativo[] {
  return FORMATOS_POR_ETAPA[etapa] ?? [];
}

export function herramientasRelevantesParaEtapa(
  etapa: EtapaProduccion,
  herramientas: readonly { readonly formatos: readonly FormatoCreativo[] }[]
): readonly { readonly formatos: readonly FormatoCreativo[] }[] {
  const formatos = formatosParaEtapa(etapa);
  return herramientas.filter((h) => h.formatos.some((f) => formatos.includes(f)));
}

export function enlaceBiblioteca(herramientaId: string): string {
  return `/library?q=${encodeURIComponent(herramientaId)}`;
}

export function carpetaProduccion(etapa: EtapaProduccion): string {
  const mapa: Record<EtapaProduccion, string> = {
    "04 Bocetos": "04 Bocetos Blender",
    "05 Referencias": "05 Referencias",
    "06 Assets": "06 Assets",
    "07 Higgsfield": "07 Higgsfield",
    "08 Montaje": "08 Montaje y finales",
    "09 Difusión": "09 Publicación y difusión",
  };
  return mapa[etapa] ?? etapa;
}
