"use client";

import { useState, useEffect } from "react";
import { ExternalLink, BookOpen, Loader2 } from "lucide-react";
import { ETAPAS_PRODUCCION } from "@/lib/library/capas-personales";
import type { EtapaProduccion } from "@/lib/library/store";
import { FORMATOS_POR_ETAPA } from "@/lib/canales/generacion-canal";
import { herramientasParaSuperficie, type HerramientaCreativa } from "@/lib/library/puente-herramientas-creativas";
import { ArchivosPasoProyecto } from "./archivos-paso-proyecto";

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

// Los pasos sin entrada en FORMATOS_POR_ETAPA (00–03) no usan herramientas de diseño abierto: se enseñan igual.

const HERRAMIENTAS = herramientasParaSuperficie("metagenesis");

function filtrarHerramientas(etapa: Etapa): readonly HerramientaCreativa[] {
    const formatos = FORMATOS_POR_ETAPA[etapa] ?? [];
    return HERRAMIENTAS.filter((h) => formatos.some((f) => h.formatos.includes(f)));
}

export function BarraHerramientasDisenoAbierto() {
    const [etapaActiva, setEtapaActiva] = useState<Etapa>("00-ficha");
    const [fichasPorPaso, setFichasPorPaso] = useState<Record<Etapa, string[]>>({} as Record<Etapa, string[]>);
    const [loading, setLoading] = useState(true);

    const herramientas = filtrarHerramientas(etapaActiva);
    const fichasIds = fichasPorPaso[etapaActiva] ?? [];

    useEffect(() => {
        let mounted = true;
        setLoading(true);
        fetch("/api/library/fichas-por-paso", { cache: "no-store" })
            .then((r) => (r.ok ? r.json() : Promise.reject(r.statusText)))
            .then((data) => {
                if (mounted) setFichasPorPaso(data as Record<Etapa, string[]>);
            })
            .catch(() => {
                if (mounted) setFichasPorPaso({} as Record<Etapa, string[]>);
            })
            .finally(() => {
                if (mounted) setLoading(false);
            });
        return () => {
            mounted = false;
        };
    }, []);

    return (
        <section aria-label="Barra de herramientas de diseño abierto" className="space-y-4">
            <div role="group" aria-label="Etapas de producción" className="flex flex-wrap gap-2">
                {ETAPAS.map((etapa) => (
                    <button
                        key={etapa}
                        role="button"
                        aria-pressed={etapaActiva === etapa}
                        onClick={() => setEtapaActiva(etapa)}
                        className={`cursor-pointer min-h-[44px] px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${
                            etapaActiva === etapa
                                ? "bg-trinity-violet/20 border border-trinity-violet/40 text-trinity-violet"
                                : "bg-white/5 border border-white/10 text-white/70 hover:bg-white/10"
                        }`}
                        data-testid={`etapa-${etapa}`}
                    >
                        {ROTULO[etapa]}
                    </button>
                ))}
            </div>

            {/* Archivos del paso */}
            <div className="space-y-2">
                <h3 className="text-sm font-semibold text-white/70">Archivos del paso</h3>
                <ArchivosPasoProyecto etapaActiva={etapaActiva} />
            </div>

            {/* Herramientas del paso */}
            <div className="space-y-2">
                <h3 className="text-sm font-semibold text-white/70">Herramientas del paso</h3>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {/* Herramientas de diseño abierto (Inkscape, Krita, Blender…) */}
                    {herramientas.map((herramienta) => (
                        <article
                            key={`os-${herramienta.id}`}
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
                                    className="cursor-pointer inline-flex min-h-[44px] items-center gap-1 px-2.5 py-1 rounded-md bg-white/5 border border-white/10 text-white/80 hover:bg-white/10 text-xs transition-colors"
                                    data-testid={`link-biblioteca-${herramienta.id}`}
                                    aria-label={`Biblioteca: ${herramienta.nombre}`}
                                >
                                    <ExternalLink className="h-3 w-3" aria-hidden />
                                    Biblioteca
                                </a>
                            </div>
                        </article>
                    ))}

                    {/* Fichas de la Biblioteca (tanda 1213) para esta etapa */}
                    {loading ? (
                        <div className="col-span-full flex items-center justify-center gap-2 text-white/50">
                            <Loader2 className="w-4 h-4 animate-spin" />
                            Cargando fichas de la Biblioteca…
                        </div>
                    ) : fichasIds.length > 0 ? (
                        fichasIds.map((id) => (
                            <article
                                key={`lib-${id}`}
                                className="rounded-xl border border-cyan-400/30 bg-cyan-500/5 p-3 backdrop-blur"
                            >
                                <header className="flex items-center gap-2 mb-2">
                                    <BookOpen className="w-4 h-4 text-cyan-300" aria-hidden />
                                    <span className="font-medium text-cyan-100 truncate">{id}</span>
                                    <span className="ml-auto text-[11px] text-cyan-300/70">Biblioteca 1213</span>
                                </header>
                                <div className="flex flex-wrap gap-2">
                                    <a
                                        href={`/library?q=${encodeURIComponent(id)}`}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="cursor-pointer inline-flex min-h-[44px] items-center gap-1 px-2.5 py-1 rounded-md bg-cyan-500/10 border border-cyan-400/30 text-cyan-100 hover:bg-cyan-500/20 text-xs transition-colors"
                                        data-testid={`link-ficha-${id}`}
                                        aria-label={`Ficha de la Biblioteca: ${id}`}
                                    >
                                        <ExternalLink className="h-3 w-3" aria-hidden />
                                        Ver ficha
                                    </a>
                                </div>
                            </article>
                        ))
                    ) : (
                        <>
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
                            {herramientas.length > 0 && fichasIds.length === 0 && (
                                <div className="col-span-full rounded-xl border border-dashed border-white/15 p-6 text-center text-white/50">
                                    No hay fichas de la Biblioteca para esta etapa.
                                </div>
                            )}
                        </>
                    )}
                </div>
            </div>
        </section>
    );
}
