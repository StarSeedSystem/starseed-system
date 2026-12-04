"use client";

import { useState } from "react";
import { FolderOpen, ExternalLink, Search } from "lucide-react";
import { herramientasParaSuperficie, type HerramientaCreativa } from "@/lib/library/puente-herramientas-creativas";

const ETAPAS = [
  "04 Bocetos",
  "05 Referencias",
  "06 Assets",
  "07 Higgsfield",
  "08 Montaje",
  "09 Difusión",
] as const;

type Etapa = (typeof ETAPAS)[number];

const HERRAMIENTAS_POR_ETAPA: Record<Etapa, readonly string[]> = {
  "04 Bocetos": ["inkscape", "krita"],
  "05 Referencias": ["inkscape", "krita", "blender"],
  "06 Assets": ["blender", "kdenlive", "olive", "natron", "hyperframes", "ffmpeg"],
  "07 Higgsfield": ["blender", "kdenlive", "olive", "natron", "hyperframes", "ffmpeg"],
  "08 Montaje": ["kdenlive", "olive", "natron", "opentimelineio", "hyperframes", "ffmpeg"],
  "09 Difusión": ["ffmpeg", "audacity", "kdenlive", "olive", "natron"],
} as const;

function enlaceBiblioteca(id: string): string {
  return `/library?q=${encodeURIComponent(id)}`;
}

function enlaceProduccion(id: string): string {
  return `/production/${id}`;
}

export function BarraHerramientasDisenoAbierto() {
  const [etapaSeleccionada, setEtapaSeleccionada] = useState<Etapa>("04 Bocetos");
  const todas = herramientasParaSuperficie("metagenesis");
  const idsEtapa = HERRAMIENTAS_POR_ETAPA[etapaSeleccionada];
  const herramientas = todas.filter((h) => idsEtapa.includes(h.id));

  return (
    <section aria-labelledby="barra-herramientas-titulo" className="rounded-xl border border-white/10 bg-black/30 p-4 backdrop-blur">
      <header className="mb-3 flex items-center gap-3">
        <Search className="h-5 w-5 text-cyan-300" aria-hidden />
        <h2 id="barra-herramientas-titulo" className="text-base font-semibold text-white/90">
          Herramientas abiertas de diseño
        </h2>
      </header>

      <div className="mb-4">
        <label htmlFor="selector-etapa" className="sr-only">
          Etapa de producción
        </label>
        <select
          id="selector-etapa"
          value={etapaSeleccionada}
          onChange={(e) => setEtapaSeleccionada(e.target.value as Etapa)}
          className="w-full cursor-pointer rounded-lg border border-white/15 bg-black/40 px-3 py-2 text-sm text-white/90 focus:outline-none focus:ring-2 focus:ring-trinity-azure/50"
          aria-label="Seleccionar etapa de producción"
        >
          {ETAPAS.map((etapa) => (
            <option key={etapa} value={etapa}>
              {etapa}
            </option>
          ))}
        </select>
      </div>

      <ul className="grid gap-3 sm:grid-cols-2" aria-label={`Herramientas para ${etapaSeleccionada}`}>
        {herramientas.map((herramienta) => (
          <li key={herramienta.id} className="flex items-center gap-3 rounded-lg border border-white/10 bg-white/5 p-3">
            <span className="font-medium text-white/90 min-w-[120px]">{herramienta.nombre}</span>
            <div className="flex flex-1 items-center gap-2">
              <a
                href={enlaceBiblioteca(herramienta.id)}
                target="_blank"
                rel="noopener noreferrer"
                className="cursor-pointer inline-flex items-center gap-1.5 rounded-md bg-trinity-azure/10 px-3 py-1.5 text-xs font-medium text-trinity-azure hover:bg-trinity-azure/20 transition-colors"
                aria-label={`Buscar ${herramienta.nombre} en la Biblioteca`}
              >
                <Search className="h-3.5 w-3.5" aria-hidden />
                Biblioteca
              </a>
              <a
                href={enlaceProduccion(herramienta.id)}
                target="_blank"
                rel="noopener noreferrer"
                className="cursor-pointer inline-flex items-center gap-1.5 rounded-md bg-amber-500/10 px-3 py-1.5 text-xs font-medium text-amber-300 hover:bg-amber-500/20 transition-colors"
                aria-label={`Abrir carpeta de producción de ${herramienta.nombre}`}
              >
                <FolderOpen className="h-3.5 w-3.5" aria-hidden />
                Producción
              </a>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
