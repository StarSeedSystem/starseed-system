"use client";

import { ArrowLeft, Filter } from "lucide-react";
import { NOMBRE_CLASE } from "@/lib/canales/habilidades-por-tipo";
import type { TipoArchivo } from "@/lib/canales/espacio-canal";

interface Props {
    clase: TipoArchivo;
    /** Nombre del archivo; sin él, se habla de «archivos de <clase>». */
    nombre?: string;
    /** Habilidades que se muestran ahora / del catálogo entero. */
    mostradas: number;
    total: number;
    /** `true` si el filtro por tipo se está aplicando (si no, se ven todas). */
    filtroAplicado: boolean;
    /** Por qué no se pudo filtrar, o qué quedó fuera. */
    motivo?: string;
    cargando?: boolean;
    onVerTodas: () => void;
    onFiltrar: () => void;
    /** `/metagenesis?canal=…` si llegaron canal y ruta. */
    hrefCanal?: string;
}

export function FranjaHabilidadesTipo({ clase, nombre, mostradas, total, filtroAplicado, motivo, cargando, onVerTodas, onFiltrar, hrefCanal }: Props) {
    const titulo = `Habilidades para ${nombre || "archivos de este tipo"} (${NOMBRE_CLASE[clase]})`;
    return (
        <section aria-label={titulo} data-testid="franja-tipo" className="flex flex-col gap-1.5 rounded-xl border border-violet-400/30 bg-violet-500/10 p-3 text-xs text-violet-50">
            <div className="flex flex-wrap items-center gap-2">
                <Filter className="h-4 w-4 shrink-0" aria-hidden />
                <h2 className="text-sm font-semibold">{titulo}</h2>
                <span role="status" className="text-[11px] text-white/70">
                    {cargando ? "Cargando el catálogo…" : `${mostradas} de ${total} habilidades`}
                </span>
                <div className="ml-auto flex flex-wrap items-center gap-2">
                    {hrefCanal ? (
                        <a href={hrefCanal} className="inline-flex min-h-[36px] cursor-pointer items-center gap-1 rounded-lg border border-white/20 px-3 text-[11px] text-white/85 hover:bg-white/10">
                            <ArrowLeft className="h-3.5 w-3.5" aria-hidden /> Volver al canal
                        </a>
                    ) : null}
                    {filtroAplicado ? (
                        <button type="button" onClick={onVerTodas} className="min-h-[36px] cursor-pointer rounded-lg border border-white/20 px-3 text-[11px] text-white/85 hover:bg-white/10">
                            Ver todas
                        </button>
                    ) : (
                        <button type="button" onClick={onFiltrar} className="min-h-[36px] cursor-pointer rounded-lg border border-white/20 px-3 text-[11px] text-white/85 hover:bg-white/10">
                            Filtrar por tipo
                        </button>
                    )}
                </div>
            </div>
            <p className="text-[11px] text-white/65" data-testid="franja-filtro">
                {filtroAplicado
                    ? `Filtro aplicado: categorías y etiquetas que el catálogo declara para ${NOMBRE_CLASE[clase]}.`
                    : "Sin filtro: se muestran todas las habilidades."}
                {motivo ? ` ${motivo}` : ""}
            </p>
        </section>
    );
}
