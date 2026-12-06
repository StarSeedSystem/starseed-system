"use client";

/*
 * AccionesHerramientasAbiertas — puente del Lienzo Universal de Creación.
 * Inkscape (SVG), Krita (raster), HyperFrames y Kdenlive (vídeo/timeline),
 * más el editor 2D y la Biblioteca en Producción StarSeed. La lista sale del
 * catálogo puro `puente-herramientas-creativas`; aquí solo se pinta y enlaza.
 */

import { useMemo } from "react";
import { ExternalLink, PenTool, Brush, Film, Video, Shapes, Library } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  herramientasParaSuperficie,
  HERRAMIENTAS_DISENO_ABIERTO,
  type FormatoCreativo,
  type HerramientaCreativa,
} from "@/lib/library/puente-herramientas-creativas";

export const ENLACE_BIBLIOTECA_PRODUCCION = "/library?tab=personal&capa=produccion-starseed";
export const ENLACE_EDITOR_2D = "/estudio";

const IDS_LIENZO = ["inkscape", "krita", "hyperframes", "kdenlive"] as const;

const URLS_HERRAMIENTAS: Record<string, string> = {
  inkscape: "https://inkscape.org",
  krita: "https://krita.org",
  hyperframes: "https://hyperframes.heygen.com",
  kdenlive: "https://kdenlive.org",
};

const ACENTOS: Record<string, string> = {
  inkscape: "text-sky-300",
  krita: "text-rose-300",
  hyperframes: "text-violet-300",
  kdenlive: "text-amber-300",
};

const ICONOS: Record<string, React.ComponentType<{ className?: string }>> = {
  inkscape: PenTool,
  krita: Brush,
  hyperframes: Film,
  kdenlive: Video,
};

export interface AccionHerramientaLienzo {
  readonly id: string;
  readonly nombre: string;
  readonly url: string;
  readonly formatos: readonly FormatoCreativo[];
}

export function herramientasDelLienzoUniversal(): readonly HerramientaCreativa[] {
  const superficie = herramientasParaSuperficie("lienzo-universal");
  const porId = new Map<string, HerramientaCreativa>();
  for (const h of superficie) porId.set(h.id, h);
  for (const h of HERRAMIENTAS_DISENO_ABIERTO) {
    if (!porId.has(h.id) && (IDS_LIENZO as readonly string[]).includes(h.id)) {
      porId.set(h.id, h);
    }
  }
  return IDS_LIENZO.flatMap((id) => porId.get(id) ?? []);
}

export function accionesHerramientasLienzoUniversal(): readonly AccionHerramientaLienzo[] {
  return herramientasDelLienzoUniversal().map((h) => ({
    id: h.id,
    nombre: h.nombre,
    url: URLS_HERRAMIENTAS[h.id] ?? "",
    formatos: h.formatos,
  }));
}

const CLASE_ACCION =
  "inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-xl border border-border/60 bg-card/40 px-3 py-2 text-xs font-medium text-foreground transition hover:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

export function AccionesHerramientasAbiertas({ className }: { className?: string }) {
  const acciones = useMemo(() => accionesHerramientasLienzoUniversal(), []);
  return (
    <section className={cn("w-full", className)} aria-label="Herramientas abiertas del Lienzo Universal">
      <div className="flex flex-wrap items-center gap-2" role="toolbar"
        aria-label="Herramientas abiertas para el lienzo y el editor 2D">
        {acciones.map((a) => {
          const Icono = ICONOS[a.id] ?? ExternalLink;
          return (
            <a key={a.id} href={a.url} target="_blank" rel="noopener noreferrer"
              className={CLASE_ACCION} aria-label={`Abrir ${a.nombre} en una pestaña nueva`}
              title={`Abrir ${a.nombre}`}>
              <Icono className={cn("h-4 w-4 shrink-0", ACENTOS[a.id])} aria-hidden="true" />
              <span>{a.nombre}</span>
              <ExternalLink className="h-3 w-3 opacity-60" aria-hidden="true" />
            </a>
          );
        })}
        <span className="mx-1 h-6 w-px bg-border/60" aria-hidden="true" />
        <a href={ENLACE_EDITOR_2D} className={CLASE_ACCION} title="Abrir el editor 2D del Estudio (exporta SVG y PNG)">
          <Shapes className="h-4 w-4 shrink-0 text-emerald-300" aria-hidden="true" />
          <span>Editor 2D</span>
        </a>
        <a href={ENLACE_BIBLIOTECA_PRODUCCION} className={CLASE_ACCION} title="Ver Producción StarSeed en la Biblioteca">
          <Library className="h-4 w-4 shrink-0 text-teal-300" aria-hidden="true" />
          <span>Biblioteca</span>
        </a>
      </div>
    </section>
  );
}

export default AccionesHerramientasAbiertas;
