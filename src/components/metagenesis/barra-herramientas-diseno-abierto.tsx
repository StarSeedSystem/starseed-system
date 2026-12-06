"use client";

import { useState } from "react";
import { Tool, FolderOpen, ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { herramientasParaSuperficie, type HerramientaCreativa } from "@/lib/library/puente-herramientas-creativas";

type Etapa = "04 Bocetos" | "05 Referencias" | "06 Assets" | "07 Higgsfield" | "08 Montaje" | "09 Difusión";

const ETAPAS: readonly Etapa[] = ["04 Bocetos", "05 Referencias", "06 Assets", "07 Higgsfield", "08 Montaje", "09 Difusión"];

const HERRAMIENTAS_POR_ETAPA: Record<Etapa, readonly string[]> = {
  "04 Bocetos": ["inkscape"],
  "05 Referencias": ["krita"],
  "06 Assets": ["blender"],
  "07 Higgsfield": ["hyperframes", "ffmpeg"],
  "08 Montaje": ["kdenlive", "olive", "natron"],
  "09 Difusión": ["opentimelineio", "ffmpeg", "audacity"],
} as const;

function nombreCarpetaProduccion(id: string): string {
  return `/produccion/${id}`;
}

export function BarraHerramientasDisenoAbierto() {
  const [etapaActiva, setEtapaActiva] = useState<Etapa>("04 Bocetos");
  const herramientas = herramientasParaSuperficie("metagenesis");
  const herramientasMap = new Map(herramientas.map((h) => [h.id, h]));
  const idsEtapa = HERRAMIENTAS_POR_ETAPA[etapaActiva];
  const herramientasEtapa = idsEtapa.map((id) => herramientasMap.get(id)).filter((h): h is HerramientaCreativa => h !== undefined);

  return (
    <section aria-labelledby="barra-herramientas-titulo" className="rounded-xl border border-white/10 bg-black/30 p-4 backdrop-blur">
      <h2 id="barra-herramientas-titulo" className="mb-3 text-sm font-semibold text-white/90">
        Herramientas de diseño abierto
      </h2>
      <div className="flex flex-wrap gap-2 mb-4" role="tablist" aria-label="Etapas del pipeline">
        {ETAPAS.map((etapa) => (
          <Button
            key={etapa}
            role="tab"
            aria-selected={etapaActiva === etapa}
            variant={etapaActiva === etapa ? "default" : "outline"}
            size="sm"
            className="cursor-pointer"
            onClick={() => setEtapaActiva(etapa)}
          >
            {etapa}
          </Button>
        ))}
      </div>
      <ul className="grid gap-3 sm:grid-cols-2" role="tabpanel" aria-label={`Herramientas para ${etapaActiva}`}>
        {herramientasEtapa.map((h) => (
          <li key={h.id} className="flex items-center gap-3 rounded-lg border border-white/10 bg-white/5 p-3">
            <Tool className="h-5 w-5 text-cyan-300 shrink-0" aria-hidden />
            <div className="flex-1 min-w-0">
              <p className="font-medium text-white/90 truncate">{h.nombre}</p>
              <p className="text-[11px] text-white/50">
                Formatos: {h.formatos.join(", ")}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <a
                href={`/library?q=${h.id}`}
                target="_blank"
                rel="noopener noreferrer"
                className="cursor-pointer inline-flex items-center gap-1 text-xs text-cyan-300 hover:text-cyan-200 transition-colors"
                aria-label={`${h.nombre} en Library`}
              >
                <ExternalLink className="h-3 w-3" aria-hidden />
                Library
              </a>
              <a
                href={nombreCarpetaProduccion(h.id)}
                target="_blank"
                rel="noopener noreferrer"
                className="cursor-pointer inline-flex items-center gap-1 text-xs text-amber-300 hover:text-amber-200 transition-colors"
                aria-label={`${h.nombre} carpeta de producción`}
              >
                <FolderOpen className="h-3 w-3" aria-hidden />
                Producción
              </a>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}