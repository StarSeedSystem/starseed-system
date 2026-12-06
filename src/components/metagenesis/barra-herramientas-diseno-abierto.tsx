"use client";

import { HerramientaCreativa, herramientasParaSuperficie } from "@/lib/library/puente-herramientas-creativas";
import { Button } from "@/components/ui/button";
import { ExternalLink, Box, LayoutGrid, Palette, MapPin } from "lucide-react";

const ETAPAS = [
  { clave: "04", label: "04 Bocetos", ids: ["inkscape", "krita"] },
  { clave: "05", label: "05 Referencias", ids: ["blender", "hyperframes"] },
  { clave: "06", label: "06 Assets", ids: ["blender", "kdenlive", "olive", "natron"] },
  { clave: "07", label: "07 Higgsfield", ids: ["blender", "kdenlive", "olive", "natron", "hyperframes", "ffmpeg"] },
  { clave: "08", label: "08 Montaje", ids: ["kdenlive", "olive", "natron", "hyperframes"] },
  { clave: "09", label: "09 Difusión", ids: ["ffmpeg", "audacity"] },
] as const;

function herramientasEtapa(superficieTools: readonly HerramientaCreativa[], ids: readonly string[]): HerramientaCreativa[] {
  const idsSet = new Set(ids);
  return superficieTools.filter((h) => idsSet.has(h.id));
}

function IconoFormato({ formato, tamaño = "h-5 w-5" }: { formato: string; tamaño?: string }) {
  const ICONOS: Record<string, React.ComponentType<{ className?: string }>> = {
    vector: Palette,
    raster: LayoutGrid,
    "3d": Box,
    video: Box,
    timeline: Box,
    audio: MapPin,
    pizarra: LayoutGrid,
    "color-lut": Palette,
  };
  const Componente = ICONOS[formato] ?? Palette;
  return <Componente className={`${tamaño} aria-hidden`} aria-hidden />;
}

interface EtapaState {
  clave: string;
  label: string;
  herramientas: readonly HerramientaCreativa[];
}

export function BarraHerramientasDisenoAbierto() {
  const superficieTools = herramientasParaSuperficie("metagenesis");
  const [etapaKey, setEtapaKey] = React.useState("04");
  const etapaActual = ETAPAS.find((e) => e.clave === etapaKey)!;

  const herramientasFiltradas = herramientasEtapa(superficieTools, etapaActual.ids);

  return (
    <section className="space-y-6" aria-label="Barra de herramientas open source por etapa">
      <header className="flex items-center justify-between border-b border-white/10 pb-4">
        <h2 className="text-xl font-semibold text-white">Diseño Abierto · Metagenesis</h2>
        <div className="flex gap-2">
          {ETAPAS.map((etapaOpcion) => (
            <button
              key={etapaOpcion.clave}
              type="button"
              className={`px-4 py-2 rounded text-sm font-medium ${etapaKey === etapaOpcion.clave ? "bg-white/10 border border-white/20 text-white" : "text-white/60 hover:text-white hover:bg-black/20 transition-colors"}`}
              onClick={() => setEtapaKey(etapaOpcion.clave)}
            >
              {etapaOpcion.label}
            </button>
          ))}
        </div>
      </header>

      {herramientasFiltradas.length === 0 ? (
        <p className="rounded-xl border border-white/10 bg-black/20 p-4 text-sm text-white/60 text-center" data-testid="herramientas-vacio">
          No hay herramientas para {etapaActual.label} en este momento.
        </p>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" data-testid="herramientas-grid">
          {herramientasFiltradas.map((herramienta) => (
            <article
              key={herramienta.id}
              className="group cursor-pointer rounded-2xl border border-white/10 bg-black/20 p-4 transition-all duration-200 hover:border-emerald-400/30 hover:bg-emerald-500/[0.03]"
              data-testid={`herramienta-${herramienta.id}`}
            >
              <div className="flex items-start gap-3">
                <div className="shrink-0 rounded-xl bg-white/5 p-2.5 text-emerald-300">
                  {herramienta.formatos.map((formato, i) => (
                    <IconoFormato formato={formato} key={i} />
                  ))}
                </div>
                <div className="min-w-0 flex-1">
                  <h3 className="truncate text-sm font-medium text-white/95">{herramienta.nombre}</h3>
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {herramienta.formatos.map((formato) => (
                      <span
                        key={formato}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-white/10 bg-black/30 px-2 py-0.5 text-[10px] text-white/70 transition-colors duration-200 hover:border-emerald-400/30 hover:text-emerald-200"
                      >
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
      )}
    </section>
  );
}