"use client";

import { useState } from "react";
import { FolderOpen, ExternalLink, Palette, Image, Box, Film, Clapperboard, Share2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { herramientasParaSuperficie, type HerramientaCreativa, type FormatoCreativo } from "@/lib/library/puente-herramientas-creativas";

type Etapa = {
    readonly id: string;
    readonly nombre: string;
    readonly formatos: readonly FormatoCreativo[];
    readonly icono: React.ReactNode;
};

const ETAPAS: readonly Etapa[] = [
    { id: "04", nombre: "Bocetos", formatos: ["vector", "pizarra"], icono: <Palette className="h-4 w-4" aria-hidden /> },
    { id: "05", nombre: "Referencias", formatos: ["vector", "raster"], icono: <Image className="h-4 w-4" aria-hidden /> },
    { id: "06", nombre: "Assets", formatos: ["3d", "vector", "raster"], icono: <Box className="h-4 w-4" aria-hidden /> },
    { id: "07", nombre: "Higgsfield", formatos: ["video"], icono: <Film className="h-4 w-4" aria-hidden /> },
    { id: "08", nombre: "Montaje", formatos: ["video", "timeline"], icono: <Clapperboard className="h-4 w-4" aria-hidden /> },
    { id: "09", nombre: "Difusión", formatos: ["video", "audio"], icono: <Share2 className="h-4 w-4" aria-hidden /> },
] as const;

function herramientasParaEtapa(etapa: Etapa): readonly HerramientaCreativa[] {
    const todas = herramientasParaSuperficie("metagenesis");
    return todas.filter((h) => h.formatos.some((f) => etapa.formatos.includes(f)));
}

export function BarraHerramientasDisenoAbierto() {
    const [etapaActiva, setEtapaActiva] = useState<Etapa>(ETAPAS[0]);
    const herramientas = herramientasParaEtapa(etapaActiva);

    return (
        <section aria-labelledby="bhda-titulo" className="rounded-2xl border border-white/10 bg-black/30 p-4 backdrop-blur">
            <h2 id="bhda-titulo" className="mb-3 text-sm font-semibold text-white/90">
                Herramientas de diseño abierto
            </h2>
            <div className="mb-3 flex flex-wrap gap-1.5" role="group" aria-label="Etapas de producción">
                {ETAPAS.map((etapa) => (
                    <Button
                        key={etapa.id}
                        variant={etapaActiva.id === etapa.id ? "default" : "outline"}
                        size="sm"
                        className="h-8 cursor-pointer gap-1.5 px-2 text-xs"
                        aria-pressed={etapaActiva.id === etapa.id}
                        onClick={() => setEtapaActiva(etapa)}
                    >
                        {etapa.icono}
                        <span>{etapa.id} {etapa.nombre}</span>
                    </Button>
                ))}
            </div>
            <ul className="grid gap-2 sm:grid-cols-2" aria-label={`Herramientas para ${etapaActiva.nombre}`}>
                {herramientas.map((h) => (
                    <li key={h.id} className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm">
                        <div className="flex items-center gap-2">
                            <span className="font-medium text-white/90">{h.nombre}</span>
                            <span className="text-[10px] text-white/50">{h.formatos.join(", ")}</span>
                        </div>
                        <div className="flex items-center gap-1.5">
                            <a
                                href={`/library?q=${h.id}`}
                                className="cursor-pointer text-cyan-300 hover:text-cyan-200 text-xs"
                                aria-label={`Ver ${h.nombre} en la Biblioteca`}
                            >
                                <ExternalLink className="h-3.5 w-3.5" aria-hidden />
                            </a>
                            <a
                                href={`/library?q=${h.id}&produccion=1`}
                                className="cursor-pointer text-amber-300 hover:text-amber-200 text-xs"
                                aria-label={`Carpeta de producción de ${h.nombre}`}
                            >
                                <FolderOpen className="h-3.5 w-3.5" aria-hidden />
                            </a>
                        </div>
                    </li>
                ))}
            </ul>
        </section>
    );
}