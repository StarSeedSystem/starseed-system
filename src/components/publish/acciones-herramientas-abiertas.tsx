"use client";

import { Button } from "@/components/ui/button";
import { ExternalLink, FileText, Image, Video, Timeline, Brush, Palette, Cube, Music, PencilSquare } from "lucide-react";
import { herramientasParaSuperficie } from "@/lib/library/puente-herramientas-creativas";
import { cn } from "@/lib/utils";

interface AccionesHerramientasAbiertasProps {
  superficie: "lienzo-universal";
  onSeleccionarHerramienta: (id: string) => void;
}

export default function AccionesHerramientasAbiertas({ superficie, onSeleccionarHerramienta }: AccionesHerramientasAbiertasProps) {
  const herramientas = herramientasParaSuperficie(superficie);

  const herramientasPorCategoria = {
    vector: ["inkscape", "penpot"],
    raster: ["krita"],
    video: ["kdenlive", "hyperframes", "ffmpeg"],
    audio: ["audacity"],
    pizarra: ["excalidraw", "tldraw"],
    tresD: ["blender"],
  };

  const categorias = Object.entries(herramientasPorCategoria).map(([categoria, ids]) => {
    const herramientasFiltradas = herramientas.filter((h) => ids.includes(h.id));
    return {
      categoria,
      herramientas: herramientasFiltradas,
    };
  });

  return (
    <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2 p-2 bg-black/20 rounded-lg border border-white/10">
      {categorias.map((categoria) => (
        <div key={categoria.categoria} className="space-y-2">
          <h3 className="text-xs font-medium text-white/60 px-2 py-1 rounded bg-black/30 w-full text-left">
            {categoria.categoria.charAt(0).toUpperCase() + categoria.categoria.slice(1)}
          </h3>
          <div className="flex flex-wrap gap-1">
            {categoria.herramientas.map((herramienta) => (
              <Button
                key={herramienta.id}
                variant="ghost"
                size="sm"
                className="gap-1.5 text-[11px] text-white/60 hover:text-white/90 cursor-pointer"
                onClick={() => onSeleccionarHerramienta(herramienta.id)}
                
              >
                <IconHerramienta id={herramienta.id} />
                {herramienta.nombre}
              </Button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

function IconHerramienta({ id }: { id: string }) {
  const icono = {
    inkscape: <FileText className="h-3.5 w-3.5" />,
    penpot: <Brush className="h-3.5 w-3.5" />,
    krita: <Image className="h-3.5 w-3.5" />,
    kdenlive: <Video className="h-3.5 w-3.5" />,
    hyperframes: <Timeline className="h-3.5 w-3.5" />,
    ffmpeg: <Cube className="h-3.5 w-3.5" />,
    audacity: <Music className="h-3.5 w-3.5" />,
    excalidraw: <PencilSquare className="h-3.5 w-3.5" />,
    tldraw: <PencilSquare className="h-3.5 w-3.5" />,
    blender: <Cube className="h-3.5 w-3.5" />,
  }[id];

  return icono || <ExternalLink className="h-3.5 w-3.5" />;
}