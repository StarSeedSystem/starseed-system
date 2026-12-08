"use client";

import { useState } from "react";

export interface Herramienta {
  nombre: string;
  bibliotecaQuery: string;
  carpetaProduccion: string;
}

const HERRAMIENTAS_POR_ETAPA: Record<string, Herramienta[]> = {
  "04 Bocetos": [
    { nombre: "Inkscape", bibliotecaQuery: "inkscape", carpetaProduccion: "/produccion/inkscape" },
    { nombre: "Penpot", bibliotecaQuery: "penpot", carpetaProduccion: "/produccion/penpot" },
  ],
  "05 Referencias": [
    { nombre: "Inkscape", bibliotecaQuery: "inkscape", carpetaProduccion: "/produccion/inkscape" },
    { nombre: "Krita", bibliotecaQuery: "krita", carpetaProduccion: "/produccion/krita" },
  ],
  "06 Assets": [
    { nombre: "Blender", bibliotecaQuery: "blender", carpetaProduccion: "/produccion/blender" },
    { nombre: "Inkscape", bibliotecaQuery: "inkscape", carpetaProduccion: "/produccion/inkscape" },
    { nombre: "Krita", bibliotecaQuery: "krita", carpetaProduccion: "/produccion/krita" },
  ],
  "07 Higgsfield": [
    { nombre: "Blender", bibliotecaQuery: "blender", carpetaProduccion: "/produccion/blender" },
    { nombre: "Kdenlive", bibliotecaQuery: "kdenlive", carpetaProduccion: "/produccion/kdenlive" },
    { nombre: "HyperFrames", bibliotecaQuery: "hyperframes", carpetaProduccion: "/produccion/hyperframes" },
  ],
  "08 Montaje": [
    { nombre: "Kdenlive", bibliotecaQuery: "kdenlive", carpetaProduccion: "/produccion/kdenlive" },
    { nombre: "Olive", bibliotecaQuery: "olive", carpetaProduccion: "/produccion/olive" },
    { nombre: "OpenTimelineIO", bibliotecaQuery: "opentimelineio", carpetaProduccion: "/produccion/opentimelineio" },
    { nombre: "HyperFrames", bibliotecaQuery: "hyperframes", carpetaProduccion: "/produccion/hyperframes" },
    { nombre: "FFmpeg", bibliotecaQuery: "ffmpeg", carpetaProduccion: "/produccion/ffmpeg" },
  ],
  "09 Difusión": [
    { nombre: "FFmpeg", bibliotecaQuery: "ffmpeg", carpetaProduccion: "/produccion/ffmpeg" },
    { nombre: "Audacity", bibliotecaQuery: "audacity", carpetaProduccion: "/produccion/audacity" },
    { nombre: "Kdenlive", bibliotecaQuery: "kdenlive", carpetaProduccion: "/produccion/kdenlive" },
  ],
};

const ETAPAS = [
  "04 Bocetos",
  "05 Referencias",
  "06 Assets",
  "07 Higgsfield",
  "08 Montaje",
  "09 Difusión",
] as const;

export interface BarraHerramientasDisenoAbiertoProps {
  etapaInicial?: (typeof ETAPAS)[number];
}

export function BarraHerramientasDisenoAbierto({
  etapaInicial = "04 Bocetos",
}: BarraHerramientasDisenoAbiertoProps) {
  const [etapa, setEtapa] = useState<typeof etapaInicial>(etapaInicial);
  const herramientas = HERRAMIENTAS_POR_ETAPA[etapa] ?? [];

  return (
    <div data-testid="barra-herramientas" className="space-y-4">
      <div>
        <label htmlFor="etapa-select" className="block text-sm font-medium mb-1">
          Etapa
        </label>
        <select
          id="etapa-select"
          role="combobox"
          value={etapa}
          onChange={(e) => setEtapa(e.target.value as typeof etapaInicial)}
          className="cursor-pointer w-full px-3 py-2 border rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
          aria-label="Seleccionar etapa"
        >
          {ETAPAS.map((e) => (
            <option key={e} value={e}>
              {e}
            </option>
          ))}
        </select>
      </div>

      <h3 className="text-lg font-semibold">Herramientas de diseño abierto</h3>

      <ul role="list" className="space-y-2">
        {herramientas.map((herramienta) => (
          <li key={herramienta.nombre} role="listitem" aria-label={`herramienta ${herramienta.nombre}`} className="flex items-center gap-4 p-2 border rounded">
            <span className="font-medium">
              {herramienta.nombre}
            </span>
            <a
              role="link"
              href={`/library?q=${herramienta.bibliotecaQuery}`}
              target="_blank"
              rel="noopener noreferrer"
              className="cursor-pointer text-blue-600 hover:underline text-sm"
              aria-label={`${herramienta.nombre} biblioteca`}
            >
              Biblioteca
            </a>
            <a
              role="link"
              href={herramienta.carpetaProduccion}
              target="_blank"
              rel="noopener noreferrer"
              className="cursor-pointer text-green-600 hover:underline text-sm"
              aria-label={`${herramienta.nombre} carpeta de producción`}
            >
              Carpeta de producción
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}