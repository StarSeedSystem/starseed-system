"use client";

import { useMemo } from "react";
import { ExternalLink, Palette, PenTool, SquarePen, Layout } from "lucide-react";
import { cn } from "@/lib/utils";
import { herramientasParaSuperficie, herramientasParaFormato, type HerramientaCreativa } from "@/lib/library/puente-herramientas-creativas";

const ACCENTES: Record<string, string> = {
  penpot: "#FF6F61",
  tldraw: "#00BFA6",
  excalidraw: "#F59E0B",
  inkscape: "#0096D6",
};

const ICONOS: Record<string, React.ComponentType<{ className?: string }>> = {
  penpot: Palette,
  tldraw: PenTool,
  excalidraw: SquarePen,
  inkscape: Layout,
};

const URLS_BASE: Record<string, string> = {
  penpot: "https://design.penpot.app",
  tldraw: "https://tldraw.com",
  excalidraw: "https://excalidraw.com",
  inkscape: "https://inkscape.org",
};

function obtenerHerramientasPizarra(): readonly HerramientaCreativa[] {
  const pizarra = herramientasParaSuperficie("pizarras");
  const vector = herramientasParaFormato("vector").filter((h) => h.id === "inkscape");
  return [...pizarra, ...vector];
}

export function BarraDisenoPizarraAbierta() {
  const herramientas = useMemo(obtenerHerramientasPizarra, []);

  const abrirHerramienta = (id: string) => {
    const url = URLS_BASE[id];
    if (url) window.open(url, "_blank", "noopener,noreferrer");
  };

  return (
    <div className="flex flex-wrap items-center gap-2" role="toolbar" aria-label="Herramientas de diseño abierto para pizarras">
      {herramientas.map((h) => {
        const Icono = ICONOS[h.id];
        const acento = ACCENTES[h.id];
        if (!Icono || !acento) return null;
        return (
          <button
            key={h.id}
            type="button"
            onClick={() => abrirHerramienta(h.id)}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition",
              "cursor-pointer",
              "border-white/10 bg-white/[0.02] hover:bg-white/5",
              `text-[${acento}] hover:border-[${acento}]/40`,
            )}
            aria-label={`Abrir ${h.nombre} en pestaña nueva`}
            title={`Abrir ${h.nombre}`}
          >
            <Icono className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{h.nombre}</span>
            <ExternalLink className="h-3 w-3 opacity-70" aria-hidden="true" />
          </button>
        );
      })}
      <div className="w-px h-6 bg-white/10 mx-1" aria-hidden="true" />
      <a
        href="/biblioteca?categoria=produccion-starseed"
        className={cn(
          "inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition",
          "cursor-pointer",
          "border-white/10 bg-white/[0.02] hover:bg-white/5 text-muted-foreground hover:text-foreground",
        )}
        title="Ver storyboards y hojas de contacto en Producción StarSeed"
      >
        <SquarePen className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>Storyboards y contactos</span>
        <ExternalLink className="h-3 w-3 opacity-70" aria-hidden="true" />
      </a>
    </div>
  );
}

export default BarraDisenoPizarraAbierta;
