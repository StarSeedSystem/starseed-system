"use client";

import { useMemo, useState } from "react";
import { FolderOpen, ExternalLink } from "lucide-react";
import { herramientasParaSuperficie, type HerramientaCreativa } from "@/lib/library/puente-herramientas-creativas";
import {
  type EtapaProduccion,
  ETAPAS_PRODUCCION,
  formatosParaEtapa,
  enlaceBiblioteca,
  carpetaProduccion,
} from "@/lib/library/etapas-herramientas";

function HerramientaCard({ herramienta, etapa }: { herramienta: HerramientaCreativa; etapa: EtapaProduccion }) {
  const formatos = herramienta.formatos.join(", ");
  const carpeta = carpetaProduccion(etapa);
  return (
    <article className="rounded-xl border border-white/10 bg-black/20 p-3 flex flex-col gap-2">
      <div className="flex items-center gap-2">
        <a
          href={enlaceBiblioteca(herramienta.id)}
          target="_blank"
          rel="noopener noreferrer"
          className="cursor-pointer font-medium text-white/90 hover:text-cyan-300 flex items-center gap-1.5"
        >
          {herramienta.nombre}
          <ExternalLink className="h-3.5 w-3.5 text-white/40" aria-hidden />
        </a>
      </div>
      <p className="text-xs text-white/50 font-mono">{formatos}</p>
      <a
        href={enlaceBiblioteca(herramienta.id)}
        target="_blank"
        rel="noopener noreferrer"
        className="cursor-pointer inline-flex items-center gap-1 text-[11px] text-white/40 hover:text-white/70"
      >
        <FolderOpen className="h-3 w-3" aria-hidden />
        {carpeta}
      </a>
    </article>
  );
}

export function BarraHerramientasDisenoAbierto() {
  const [etapa, setEtapa] = useState<EtapaProduccion>("04 Bocetos");
  const herramientas = useMemo(() => herramientasParaSuperficie("metagenesis"), []);
  const formatosEtapa = useMemo(() => formatosParaEtapa(etapa), [etapa]);
  const herramientasFiltradas = useMemo(
    () =>
      herramientas.filter((h) => h.formatos.some((f) => formatosEtapa.includes(f))),
    [herramientas, formatosEtapa]
  );

  return (
    <section
      data-testid="barra-herramientas-diseno-abierto"
      aria-labelledby="barra-herramientas-titulo"
      className="rounded-2xl border border-white/10 bg-black/30 p-4 backdrop-blur"
    >
      <header className="mb-4">
        <h2 id="barra-herramientas-titulo" className="text-sm font-semibold text-white/90">
          Herramientas de diseño abierto
        </h2>
        <p className="text-xs text-white/50">MetaGenesis · etapa activa: {etapa}</p>
      </header>
      <div className="mb-4">
        <label htmlFor="etapa-select" className="sr-only">
          Seleccionar etapa de producción
        </label>
        <select
          id="etapa-select"
          value={etapa}
          onChange={(e) => setEtapa(e.target.value as EtapaProduccion)}
          className="cursor-pointer w-full rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-sm text-white/90 focus:outline-none focus:ring-2 focus:ring-cyan-400/50"
          aria-label="Etapa de producción"
        >
          {ETAPAS_PRODUCCION.map((e) => (
            <option key={e} value={e}>
              {e}
            </option>
          ))}
        </select>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" role="list" aria-label="Herramientas disponibles">
        {herramientasFiltradas.map((h) => (
          <li key={h.id} role="listitem">
            <HerramientaCard herramienta={h} etapa={etapa} />
          </li>
        ))}
        {!herramientasFiltradas.length && (
          <p className="col-span-full text-center text-xs text-white/40 py-4">
            No hay herramientas para esta etapa.
          </p>
        )}
      </div>
    </section>
  );
}
