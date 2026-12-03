"use client";

import { useState } from "react";
import { Wrench, FolderOpen } from "lucide-react";
import { herramientasParaSuperficie, type HerramientaCreativa } from "@/lib/library/puente-herramientas-creativas";

export const ETAPAS = ["04 Bocetos", "05 Referencias", "06 Assets", "07 Higgsfield", "08 Montaje", "09 Difusión"] as const;
type Etapa = (typeof ETAPAS)[number];

const FORMATOS_POR_ETAPA: Record<Etapa, readonly string[]> = {
  "04 Bocetos": ["vector", "pizarra"],
  "05 Referencias": ["raster", "vector"],
  "06 Assets": ["3d", "vector", "raster"],
  "07 Higgsfield": ["video", "3d"],
  "08 Montaje": ["video", "timeline", "audio"],
  "09 Difusión": ["video", "audio"],
} as const;

function herramientasParaEtapa(etapa: Etapa) {
  const formatos = new Set(FORMATOS_POR_ETAPA[etapa]);
  return herramientasParaSuperficie("metagenesis").filter((h) => h.formatos.some((f) => formatos.has(f)));
}

const enlaceBiblioteca = (id: string) => `/library?q=${id}`;
const enlaceProduccion = (id: string) => `/produccion/${id}`;

export function BarraHerramientasDisenoAbierto() {
  const [etapa, setEtapa] = useState<Etapa>("04 Bocetos");
  const herramientas = herramientasParaEtapa(etapa);

  return (
    <section aria-labelledby="barra-herramientas-titulo" className="rounded-xl border border-white/10 bg-black/30 p-4 backdrop-blur">
      <header className="flex items-center gap-3 mb-4">
        <Wrench className="h-5 w-5 text-cyan-300" aria-hidden />
        <h2 id="barra-herramientas-titulo" className="text-base font-semibold text-white/90">Herramientas de diseño abierto</h2>
      </header>
      <div className="mb-4">
        <label htmlFor="selector-etapa" className="sr-only">Seleccionar etapa</label>
        <select id="selector-etapa" value={etapa} onChange={(e) => setEtapa(e.target.value as Etapa)} className="w-full cursor-pointer rounded-lg border border-white/10 bg-black/20 px-3 py-2 text-sm text-white/90 focus:outline-none focus:ring-2 focus:ring-cyan-400/50 appearance-none bg-[url('data:image/svg+xml;charset=utf-8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%2216%22%20height%3D%2216%22%20viewBox%3D%220%200%2016%2016%22%3E%3Cpath%20fill%3D%22%23ffffff%22%20d%3D%22M4.646%207.646a.5.5%200%200%201%20.708%200L8%2010.293l2.646-2.647a.5.5%200%200%201%20.708.708l-3%203a.5.5%200%200%201-.708%200l-3-3a.5.5%200%200%201%200-.708z%22%2F%3E%3C%2Fsvg%3E')] bg-no-repeat bg-right-3" aria-label="Seleccionar etapa de diseño">
          {ETAPAS.map((e) => <option key={e} value={e}>{e}</option>)}
        </select>
      </div>
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" aria-label={`Herramientas para ${etapa}`}>
        {herramientas.map((h) => (
          <li key={h.id} className="flex flex-col gap-2 rounded-lg border border-white/10 bg-black/20 p-3">
            <div className="flex items-center justify-between">
              <span className="font-medium text-white/90">{h.nombre}</span>
              <span className="text-[11px] text-white/50">{h.formatos.join(", ")}</span>
            </div>
            <div className="flex flex-wrap gap-2">
              <a href={enlaceBiblioteca(h.id)} target="_blank" rel="noopener noreferrer" className="cursor-pointer inline-flex items-center gap-1.5 rounded-md border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs text-white/80 hover:bg-white/10 transition-colors" aria-label={`Ver ${h.nombre} en la Biblioteca`}>
                <FolderOpen className="h-3 w-3" aria-hidden /> Biblioteca
              </a>
              <a href={enlaceProduccion(h.id)} target="_blank" rel="noopener noreferrer" className="cursor-pointer inline-flex items-center gap-1.5 rounded-md border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs text-white/80 hover:bg-white/10 transition-colors" aria-label={`Abrir carpeta de producción de ${h.nombre}`}>
                <FolderOpen className="h-3 w-3" aria-hidden /> Producción
              </a>
            </div>
          </li>
        ))}
        {herramientas.length === 0 && <li className="col-span-full text-center text-white/50 text-sm py-4">No hay herramientas para esta etapa.</li>}
      </ul>
    </section>
  );
}