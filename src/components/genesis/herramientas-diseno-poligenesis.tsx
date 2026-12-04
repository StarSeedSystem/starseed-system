"use client";

import { HerramientaCreativa, herramientasParaSuperficie } from "@/lib/library/puente-herramientas-creativas";
import { Button } from "@/components/ui/button";
import { ExternalLink, Palette, Box, Film, LayoutGrid } from "lucide-react";

const ICONOS_FORMATO: Record<string, React.ComponentType<{ className?: string }>> = {
  vector: Palette,
  raster: LayoutGrid,
  "3d": Box,
  video: Film,
  timeline: Film,
  audio: Film,
  pizarra: LayoutGrid,
  "color-lut": Palette,
};

function IconoFormato({ formato, tamaño = "h-5 w-5" }: { formato: string; tamaño?: string }) {
  const Componente = ICONOS_FORMATO[formato] ?? Palette;
  return <Componente className={`${tamaño} aria-hidden`} aria-hidden />;
}

export function HerramientasDisenoPoliGenesis() {
  const herramientas = herramientasParaSuperficie("poligenesis");

  if (herramientas.length === 0) {
    return (
      <p className="rounded-xl border border-white/10 bg-black/20 p-4 text-sm text-white/60 text-center" data-testid="herramientas-vacio">
        No hay kits de diseño disponibles para PoliGenesis en este momento.
      </p>
    );
  }

  return (
    <section className="space-y-4" data-testid="herramientas-diseno-poligenesis" aria-label="Kits de diseño para PoliGenesis">
      <div className="flex items-center gap-2 rounded-2xl border border-emerald-400/20 bg-emerald-500/[0.05] p-3">
        <Palette className="h-4 w-4 shrink-0 text-emerald-300" aria-hidden />
        <h2 className="text-sm font-semibold text-white/90">Kits de diseño abiertos para PoliGenesis</h2>
        <span className="ml-auto text-[11px] text-white/50">{herramientas.length} herramientas</span>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {herramientas.map((herramienta) => (
          <article
            key={herramienta.id}
            className="group cursor-pointer rounded-2xl border border-white/10 bg-black/20 p-4 transition-all duration-200 hover:border-emerald-400/30 hover:bg-emerald-500/[0.03]"
            data-testid={`herramienta-${herramienta.id}`}
          >
            <div className="flex items-start gap-3">
              <div className="shrink-0 rounded-xl bg-white/5 p-2.5 text-emerald-300">
                <IconoFormato formato={herramienta.formatos[0]} />
              </div>
              <div className="min-w-0 flex-1">
                <h3 className="truncate text-sm font-medium text-white/95">{herramienta.nombre}</h3>
                <div className="mt-1.5 flex flex-wrap gap-1">
                  {herramienta.formatos.map((formato) => (
                    <span
                      key={formato}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-white/10 bg-black/30 px-2 py-0.5 text-[10px] text-white/70 transition-colors duration-200 hover:border-emerald-400/30 hover:text-emerald-200"
                    >
                      <IconoFormato formato={formato} tamaño="h-2.5 w-2.5" />
                      {formato}
                    </span>
                  ))}
                </div>
              </div>
            </div>
            <div className="mt-3 flex items-center justify-end">
              <Button
                variant="ghost"
                size="sm"
                className="h-7 gap-1 text-xs text-white/70 hover:text-emerald-200"
                aria-label={`Abrir ${herramienta.nombre} en la Biblioteca`}
              >
                <ExternalLink className="h-3.5 w-3.5" aria-hidden />
                Abrir en Biblioteca
              </Button>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
