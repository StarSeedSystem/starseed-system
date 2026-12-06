"use client";

import { useState } from "react";
import { FolderOpen, ExternalLink } from "lucide-react";
import { herramientasParaSuperficie, type HerramientaCreativa, type FormatoCreativo } from "@/lib/library/puente-herramientas-creativas";

const ETAPAS = ["04 Bocetos", "05 Referencias", "06 Assets", "07 Higgsfield", "08 Montaje", "09 Difusión"] as const;
type Etapa = (typeof ETAPAS)[number];

const FORMATOS_POR_ETAPA: Record<Etapa, readonly FormatoCreativo[]> = {
    "04 Bocetos": ["vector"],
    "05 Referencias": ["pizarra"],
    "06 Assets": ["raster", "vector"],
    "07 Higgsfield": ["3d", "video"],
    "08 Montaje": ["video", "timeline"],
    "09 Difusión": ["video", "audio", "color-lut"],
} as const;

const HERRAMIENTAS = herramientasParaSuperficie("metagenesis");

function filtrarHerramientas(etapa: Etapa): readonly HerramientaCreativa[] {
    const formatos = FORMATOS_POR_ETAPA[etapa];
    return HERRAMIENTAS.filter((h) => formatos.some((f) => h.formatos.includes(f)));
}

export function BarraHerramientasDisenoAbierto() {
    const [etapaActiva, setEtapaActiva] = useState<Etapa>("04 Bocetos");
    const herramientas = filtrarHerramientas(etapaActiva);

    return (
        <section aria-label="Barra de herramientas de diseño abierto" className="space-y-4">
            <div role="group" aria-label="Etapas de producción" className="flex flex-wrap gap-2">
                {ETAPAS.map((etapa) => (
                    <button
                        key={etapa}
                        role="button"
                        aria-pressed={etapaActiva === etapa}
                        onClick={() => setEtapaActiva(etapa)}
                        className={`cursor-pointer px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${
                            etapaActiva === etapa
                                ? "bg-trinity-violet/20 border border-trinity-violet/40 text-trinity-violet"
                                : "bg-white/5 border border-white/10 text-white/70 hover:bg-white/10"
                        }`}
                        data-testid={`etapa-${etapa.replace(/\s+/g, "-")}`}
                    >
                        {etapa}
                    </button>
                ))}
            </div>

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {herramientas.map((herramienta) => (
                    <article
                        key={herramienta.id}
                        className="rounded-xl border border-white/10 bg-black/20 p-3 backdrop-blur"
                    >
                        <header className="flex items-center gap-2 mb-2">
                            <span className="font-medium text-white/90">{herramienta.nombre}</span>
                            <span className="ml-auto text-[11px] text-white/40">
                                {herramienta.formatos.join(", ")}
                            </span>
                        </header>
                        <div className="flex flex-wrap gap-2">
                            <a
                                href={`/library?q=${encodeURIComponent(herramienta.nombre)}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="cursor-pointer inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white/5 border border-white/10 text-white/80 hover:bg-white/10 text-xs transition-colors"
                                data-testid={`link-biblioteca-${herramienta.id}`}
                                aria-label={`Biblioteca: ${herramienta.nombre}`}
                            >
                                <ExternalLink className="h-3 w-3" aria-hidden />
                                Biblioteca
                            </a>
                            <a
                                href={`/produccion/${herramienta.id}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="cursor-pointer inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white/5 border border-white/10 text-white/80 hover:bg-white/10 text-xs transition-colors"
                                data-testid={`link-produccion-${herramienta.id}`}
                                aria-label={`Producción: ${herramienta.nombre}`}
                            >
                                <FolderOpen className="h-3 w-3" aria-hidden />
                                Producción
                            </a>
                        </div>
                    </article>
                ))}
                {herramientas.length === 0 && (
                    <div className="col-span-full rounded-xl border border-dashed border-white/15 p-6 text-center text-white/50">
                        Sin herramientas open source para esta etapa en la superficie MetaGenesis.
                    </div>
                )}
            </div>
        </section>
    );
}