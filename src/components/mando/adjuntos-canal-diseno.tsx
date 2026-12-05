"use client";

import { Badge } from "@/components/ui/badge";
import Link from "next/link";
import {
    normalizarAdjuntosDiseno,
    agruparAdjuntosPorFormato,
    etiquetaFormatoDiseno,
    type AdjuntoNormalizado,
    type AdjuntosPorFormato,
    type FormatoDiseno,
    FORMATOS_DISENO,
} from "@/lib/mando/archivos-canal-diseno";
import type { AdjuntoRicoCanal } from "@/lib/mando/mensajes-ricos-canal";

const COLORES_FORMATO: Record<FormatoDiseno, string> = {
    "vector-svg": "border-emerald-500/50 text-emerald-400",
    imagen: "border-sky-500/50 text-sky-400",
    video: "border-rose-500/50 text-rose-400",
    audio: "border-amber-500/50 text-amber-400",
    timeline: "border-violet-500/50 text-violet-400",
    "blender-3d": "border-orange-500/50 text-orange-400",
    lut: "border-fuchsia-500/50 text-fuchsia-400",
    "hyperframes-html": "border-cyan-500/50 text-cyan-400",
    json: "border-lime-500/50 text-lime-400",
    markdown: "border-gray-500/50 text-gray-400",
    csv: "border-yellow-500/50 text-yellow-400",
    archivo: "border-white/50 text-white/400",
};

export function AdjuntosCanalDiseno({
    adjuntos,
}: {
    adjuntos: AdjuntoRicoCanal[];
}) {
    const normalizados = normalizarAdjuntosDiseno(adjuntos);
    const agrupados = agruparAdjuntosPorFormato(normalizados);

    const formatosConContenido = FORMATOS_DISENO.filter(
        (f) => agrupados[f].length > 0
    );

    if (formatosConContenido.length === 0) {
        return null;
    }

    return (
        <div className="space-y-3" data-testid="adjuntos-canal-diseno">
            {formatosConContenido.map((formato) => {
                const items = agrupados[formato];
                const color = COLORES_FORMATO[formato];
                const etiqueta = etiquetaFormatoDiseno(formato);

                return (
                    <section key={formato} className="space-y-2" data-testid={`formato-${formato}`}>
                        <div className="flex items-center gap-2">
                            <Badge
                                variant="outline"
                                className={`text-xs ${color}`}
                            >
                                {etiqueta}
                            </Badge>
                            <span className="text-xs text-white/50">
                                {items.length} archivo{items.length > 1 ? "s" : ""}
                            </span>
                        </div>

                        <div className="flex flex-wrap gap-2 ml-6">
                            {items.map((item) => (
                                <article
                                    key={`${item.nombre}-${item.formatoNormalizado}`}
                                    className="flex items-center gap-2 rounded-md border border-white/10 bg-black/30 p-2 text-xs transition-colors hover:bg-black/50 cursor-pointer"
                                    data-testid={`adjunto-${item.nombre.replace(/[^a-z0-9]/gi, "-")}`}
                                >
                                    <span className="truncate max-w-[200px] text-white/80">
                                        {item.extracto ?? item.nombre}
                                    </span>

                                    <div className="flex items-center gap-1 ml-auto">
                                        <Link
                                            href="/biblioteca/visor"
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="underline text-white/60 hover:text-white"
                                            title="Abrir en Biblioteca (Maggabox)"
                                            data-testid={`abrir-biblioteca-${item.nombre.replace(/[^a-z0-9]/gi, "-")}`}
                                        >
                                            Biblioteca
                                        </Link>

                                        {item.tieneCopiaDrive && item.url_drive && (
                                            <a
                                                href={item.url_drive}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="text-white/40 hover:text-white/60 transition-colors"
                                                title="Copia Drive"
                                                data-testid={`copia-drive-${item.nombre.replace(/[^a-z0-9]/gi, "-")}`}
                                            >
                                                Drive
                                            </a>
                                        )}
                                    </div>
                                </article>
                            ))}
                        </div>
                    </section>
                );
            })}
        </div>
    );
}