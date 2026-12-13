"use client";

import { useState } from "react";
import { FolderOpen, ExternalLink } from "lucide-react";
import { ETAPAS_PRODUCCION } from "@/lib/library/capas-personales";
import type { EtapaProduccion } from "@/lib/library/store";
import { herramientasParaSuperficie, type HerramientaCreativa, type FormatoCreativo } from "@/lib/library/puente-herramientas-creativas";

// Pasos canónicos de producción (00–09), en su orden; las etiquetas de 04–09 son las de siempre.
const ETAPAS = ETAPAS_PRODUCCION;
type Etapa = EtapaProduccion;

const ROTULO: Record<Etapa, string> = {
    "00-ficha": "00 Ficha",
    "01-guion": "01 Guion",
    "02-storyboard": "02 Storyboard",
    "03-plan-escenas": "03 Plan de escenas",
    "04-bocetos-3d": "04 Bocetos",
    "05-referencias": "05 Referencias",
    "06-assets": "06 Assets",
    "07-higgsfield": "07 Higgsfield",
    "08-montaje": "08 Montaje",
    "09-publicacion": "09 Difusión",
};

// Los pasos sin entrada aquí (00–03) no usan herramientas de diseño abierto: se enseñan igual.
const FORMATOS_POR_ETAPA: Partial<Record<Etapa, readonly FormatoCreativo[]>> = {
    "04-bocetos-3d": ["vector"],
    "05-referencias": ["pizarra"],
    "06-assets": ["raster", "vector"],
    "07-higgsfield": ["3d", "video"],
    "08-montaje": ["video", "timeline"],
    "09-publicacion": ["video", "audio", "color-lut"],
};

const HERRAMIENTAS = herramientasParaSuperficie("metagenesis");

function filtrarHerramientas(etapa: Etapa): readonly HerramientaCreativa[] {
    const formatos = FORMATOS_POR_ETAPA[etapa] ?? [];
    return HERRAMIENTAS.filter((h) => formatos.some((f) => h.formatos.includes(f)));
}

export function BarraHerramientasDisenoAbierto() {
    const [etapaActiva, setEtapaActiva] = useState<Etapa>("04-bocetos-3d");
    const herramientas = filtrarHerramientas(etapaActiva);

    return (
        <section aria-label="Barra de herramientas de diseño abierto" className="space-y-4">
            <div role="group" aria-label="Etapas de producción" className="flex flex-wrap gap-2">
                {ETAPAS.map((etapa) => (
                    <button
                        key={etapa}
                        type="button"
                        aria-pressed={etapaActiva === etapa}
                        aria-label={ROTULO[etapa]}
                        onClick={() => setEtapaActiva(etapa)}
                        className={`cursor-pointer min-h-[44px] px-3 py-1.5 rounded-lg text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-trinity-violet/60 ${
                            etapaActiva === etapa
                                ? "bg-trinity-violet/20 border border-trinity-violet/50 text-trinity-violet"
                                : "bg-white/5 border border-white/10 text-white/80 hover:bg-white/10"
                        }`}
                        data-testid={`etapa-${etapa}`}
                    >
                        {ROTULO[etapa]}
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
                {herramientas.length === 0 && !FORMATOS_POR_ETAPA[etapaActiva] && (
                    <div className="col-span-full rounded-xl border border-dashed border-white/15 p-6 text-center text-white/50">
                        Este paso se trabaja en la carpeta del caso; no usa herramientas de diseño abierto.
                    </div>
                )}
                {herramientas.length === 0 && FORMATOS_POR_ETAPA[etapaActiva] && (
                    <div className="col-span-full rounded-xl border border-dashed border-white/15 p-6 text-center text-white/50">
                        Sin herramientas open source para esta etapa en la superficie MetaGenesis.
                    </div>
                )}
            </div>
        </section>
    );
}