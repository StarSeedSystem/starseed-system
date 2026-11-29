"use client";

/**
 * CER1128-DISEÑO · Plegable: un bloque desplegable accesible y sencillo (sin reordenar), para dentro de una tarjeta o
 * de una sección: cabecera-botón con `aria-expanded` / `aria-controls`, contenido en una región con su título.
 * · `montarAlAbrir`: el contenido no se monta hasta la primera vez que se abre (vistas pesadas).
 * · `abierto` + `onCambio`: controlado desde fuera (p. ej. abrir los ajustes de una neurona desde su tarjeta).
 */

import { useEffect, useId, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

export interface PropsPlegable {
    titulo: ReactNode;
    descripcion?: ReactNode;
    icono?: ReactNode;
    /** Algo corto a la derecha del título (un contador, un estado). */
    extra?: ReactNode;
    abiertoPorDefecto?: boolean;
    /** Controlado. */
    abierto?: boolean;
    onCambio?: (abierto: boolean) => void;
    montarAlAbrir?: boolean;
    children: ReactNode;
    testId?: string;
    className?: string;
    /** Estilo más discreto para bloques anidados. */
    discreto?: boolean;
}

export function Plegable({ titulo, descripcion, icono, extra, abiertoPorDefecto = false, abierto, onCambio, montarAlAbrir = false, children, testId, className, discreto }: PropsPlegable) {
    const base = useId();
    const [propio, setPropio] = useState(abiertoPorDefecto);
    const abiertoReal = abierto ?? propio;
    const [montado, setMontado] = useState(abiertoReal || !montarAlAbrir);
    useEffect(() => {
        if (abiertoReal && !montado) setMontado(true);
    }, [abiertoReal, montado]);
    const alternar = () => {
        const v = !abiertoReal;
        if (abierto === undefined) setPropio(v);
        onCambio?.(v);
    };
    return (
        <div
            data-testid={testId}
            data-abierto={abiertoReal ? "si" : "no"}
            className={cn("rounded-xl border", discreto ? "border-white/[0.07] bg-white/[0.015]" : "border-white/10 bg-white/[0.03]", className)}
        >
            <button
                type="button"
                id={`${base}-cab`}
                aria-expanded={abiertoReal}
                aria-controls={`${base}-cont`}
                onClick={alternar}
                className="flex min-h-12 w-full cursor-pointer items-center gap-3 rounded-xl px-3 py-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-sky-400/70 [@media(pointer:coarse)]:min-h-14"
            >
                {icono && <span className="shrink-0 text-white/60" aria-hidden>{icono}</span>}
                <span className="min-w-0 flex-1">
                    <span className="block text-[13px] font-semibold text-white/85">{titulo}</span>
                    {descripcion && <span className="mt-0.5 block text-[11px] leading-snug text-white/50">{descripcion}</span>}
                </span>
                {extra && <span className="shrink-0 text-[11px] text-white/55">{extra}</span>}
                <ChevronDown className={cn("h-4 w-4 shrink-0 text-white/45 transition-transform motion-reduce:transition-none", abiertoReal && "rotate-180")} aria-hidden />
            </button>
            <div id={`${base}-cont`} role="region" aria-labelledby={`${base}-cab`} hidden={!abiertoReal} className="border-t border-white/[0.07] px-3 py-3">
                {montado || abiertoReal ? children : null}
            </div>
        </div>
    );
}

export default Plegable;
