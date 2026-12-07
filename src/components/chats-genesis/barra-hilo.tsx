"use client";

/**
 * Chats de Genesis · barra de herramientas del hilo (GEN1201V)
 * ─────────────────────────────────────────────────────────────────────────────
 * Las opciones que faltaban frente a la pestaña «Chats» de Astraura: buscar en el hilo,
 * filtrar por autor (persona, director, agente), adjuntar, pantalla completa y ajustes.
 * Adjuntar solo prepara nombres de archivo en este aparato: nada se sube ni se envía solo.
 */

import { useRef } from "react";
import { Paperclip, Search, Settings2, X } from "lucide-react";

import { cn } from "@/lib/utils";

import type { FiltroAutor } from "./herramientas-canal";
import { BotonPantallaCompleta } from "./pantalla-completa-hilo";

const AUTORES: { id: FiltroAutor; etiqueta: string }[] = [
    { id: "todos", etiqueta: "Todos" },
    { id: "persona", etiqueta: "Persona" },
    { id: "director", etiqueta: "Director" },
    { id: "agente", etiqueta: "Agente" },
];

export interface BarraHiloProps {
    busqueda: string;
    onBuscar: (texto: string) => void;
    autor: FiltroAutor;
    onAutor: (autor: FiltroAutor) => void;
    pantallaCompleta: boolean;
    onPantallaCompleta: () => void;
    onAdjuntar?: (nombres: string[]) => void;
    onAjustes?: () => void;
    adjuntos?: readonly string[];
    onQuitarAdjunto?: (nombre: string) => void;
}

export function BarraHilo({
    busqueda,
    onBuscar,
    autor,
    onAutor,
    pantallaCompleta,
    onPantallaCompleta,
    onAdjuntar,
    onAjustes,
    adjuntos = [],
    onQuitarAdjunto,
}: BarraHiloProps) {
    const archivoRef = useRef<HTMLInputElement | null>(null);

    return (
        <div data-testid="barra-hilo" className="flex shrink-0 flex-col gap-1.5 rounded-lg border border-white/10 bg-white/[0.03] px-2 py-1.5 text-[11px]">
            <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                <label className="flex min-h-9 min-w-[9rem] flex-1 items-center gap-1.5 rounded-lg border border-white/12 bg-background/60 px-2 text-white/70 focus-within:border-cyan-400/50">
                    <Search className="size-3.5 shrink-0" aria-hidden />
                    <input
                        type="search"
                        value={busqueda}
                        onChange={(e) => onBuscar(e.target.value)}
                        aria-label="Buscar en el hilo"
                        placeholder="Buscar en el hilo…"
                        className="min-w-0 flex-1 bg-transparent py-1 text-[12px] text-white placeholder:text-white/40 focus:outline-none"
                    />
                    {busqueda ? (
                        <button type="button" onClick={() => onBuscar("")} aria-label="Limpiar la búsqueda" className="grid size-6 shrink-0 cursor-pointer place-items-center rounded text-white/50 hover:text-white">
                            <X className="size-3.5" aria-hidden />
                        </button>
                    ) : null}
                </label>
                <div role="group" aria-label="Filtrar por autor" className="flex flex-wrap gap-1">
                    {AUTORES.map((a) => (
                        <button
                            key={a.id}
                            type="button"
                            aria-pressed={autor === a.id}
                            data-testid={`filtro-autor-${a.id}`}
                            onClick={() => onAutor(a.id)}
                            className={cn(
                                "min-h-9 cursor-pointer rounded-lg border px-2 py-1 transition-colors",
                                autor === a.id ? "border-cyan-400/60 bg-cyan-500/20 text-white" : "border-white/10 text-white/65 hover:bg-white/[0.06] hover:text-white",
                            )}
                        >
                            {a.etiqueta}
                        </button>
                    ))}
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                    <input
                        ref={archivoRef}
                        type="file"
                        multiple
                        data-testid="adjuntar-archivos"
                        aria-label="Adjuntar archivos"
                        className="sr-only"
                        onChange={(e) => {
                            const nombres = Array.from(e.target.files ?? []).map((f) => f.name);
                            if (nombres.length > 0) onAdjuntar?.(nombres);
                            e.target.value = "";
                        }}
                    />
                    <button
                        type="button"
                        onClick={() => archivoRef.current?.click()}
                        aria-label="Adjuntar archivos"
                        className="flex min-h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-white/12 bg-white/[0.04] px-2.5 text-white/80 transition-colors hover:bg-white/[0.09] hover:text-white"
                    >
                        <Paperclip className="size-3.5" aria-hidden /> Adjuntar
                    </button>
                    {onAjustes ? (
                        <button
                            type="button"
                            onClick={onAjustes}
                            aria-label="Ajustes del chat"
                            className="flex min-h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-white/12 bg-white/[0.04] px-2.5 text-white/80 transition-colors hover:bg-white/[0.09] hover:text-white"
                        >
                            <Settings2 className="size-3.5" aria-hidden /> Ajustes
                        </button>
                    ) : null}
                    <BotonPantallaCompleta abierta={pantallaCompleta} onClick={onPantallaCompleta} />
                </div>
            </div>
            {adjuntos.length > 0 ? (
                <ul className="flex flex-wrap gap-1">
                    {adjuntos.map((n) => (
                        <li key={n} className="flex items-center gap-1 rounded border border-cyan-400/30 bg-cyan-500/10 px-1.5 py-0.5 text-[10.5px] text-cyan-100">
                            <span className="min-w-0 break-words [overflow-wrap:anywhere]">{n}</span>
                            {onQuitarAdjunto ? (
                                <button type="button" onClick={() => onQuitarAdjunto(n)} aria-label={`Quitar ${n}`} className="cursor-pointer text-cyan-200/70 hover:text-white">
                                    <X className="size-3" aria-hidden />
                                </button>
                            ) : null}
                        </li>
                    ))}
                </ul>
            ) : null}
        </div>
    );
}

export default BarraHilo;
