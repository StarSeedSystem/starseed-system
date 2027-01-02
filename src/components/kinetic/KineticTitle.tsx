"use client";

import { Fragment, useEffect, useLayoutEffect, useState } from "react";
import { motion, type Transition } from "framer-motion";
import { cn } from "@/lib/utils";
export type VarianteKineticTitle = "sobria" | "expresiva" | "experimental";
export interface KineticTitleProps {
    titulo: string;
    variante?: VarianteKineticTitle;
    ritmo?: number;
    className?: string;
    stiffness?: number;
    damping?: number;
    mass?: number;
}

// Solo azul (guía) y esmeralda (creación) en texto; ámbar en la regla y carmesí (anchor) en un punto.
const COLORES_EXPRESIVA = ["text-trinity-azure", "text-trinity-emerald"] as const;
// Subrayado que crece al pasar el cursor: solo transform, sin tocar la caja del texto.
const SUBRAYADO =
    "pointer-events-none absolute inset-x-0 bottom-0 h-0.5 origin-left scale-x-0 bg-current transition-transform duration-200 group-hover:scale-x-100";
const RESORTES: Record<VarianteKineticTitle, { stiffness: number; damping: number; mass: number }> = {
    sobria: { stiffness: 120, damping: 24, mass: 1 },
    expresiva: { stiffness: 220, damping: 12, mass: 0.9 },
    experimental: { stiffness: 180, damping: 14, mass: 1 },
};
function useMovimientoReducido(): boolean {
    const [reducido, setReducido] = useState(false);
    const efecto = typeof window !== "undefined" ? useLayoutEffect : useEffect;
    efecto(() => {
        if (typeof window.matchMedia !== "function") return;
        const consulta = window.matchMedia("(prefers-reduced-motion: reduce)");
        const actualizar = () => setReducido(consulta.matches);
        actualizar();
        consulta.addEventListener?.("change", actualizar);
        return () => consulta.removeEventListener?.("change", actualizar);
    }, []);
    return reducido;
}
export function KineticTitle(props: KineticTitleProps) {
    const { titulo, variante = "sobria", ritmo = 90, className, stiffness, damping, mass } = props;
    const reducido = useMovimientoReducido();
    const tramos = titulo.trim().split(/\s+/).filter(Boolean);
    if (tramos.length === 0) return null;
    const base = RESORTES[variante];
    const resorte = { stiffness: stiffness ?? base.stiffness, damping: damping ?? base.damping, mass: mass ?? base.mass };
    const paso = Math.max(0, ritmo) * (variante === "expresiva" ? 0.6 : 1);
    const transicion = (indice: number, letra: number): Transition => ({
        type: "spring", ...resorte, delay: (indice * paso + letra * 30) / 1000,
    });
    // Las palabras no se funden: suben desde una máscara (cada tramo recorta lo que aún no subió).
    const subida = variante === "sobria" ? 8 : variante === "experimental" ? 12 : 18;

    return (
        <h2
            className={cn(
                "relative isolate overflow-hidden rounded-[24px] bg-zinc-950 px-fib-6 py-fib-5",
                "font-sans text-[28px] font-bold leading-[1.15] tracking-tight md:text-[35px]",
                className,
            )}
            data-movimiento={reducido ? "reducido" : "animado"}
            aria-label={tramos.join(" ")}
        >
            {/* top-1/3 parte el alto en 1:2 sin cruzar el centro (ADN, jugada rara). */}
            <span
                aria-hidden="true"
                data-horizonte
                className={cn(
                    "pointer-events-none absolute inset-x-0 top-1/3 z-0 h-px",
                    variante === "expresiva" ? "bg-trinity-amber/60" : "bg-trinity-azure/60",
                )}
            />
            {variante === "expresiva" && (
                <span aria-hidden="true" data-anchor className="pointer-events-none absolute right-3 top-3 z-0 h-3 w-3 rounded-full bg-trinity-crimson" />
            )}
            <span className="relative z-10 flex flex-wrap items-baseline gap-x-fib-5 gap-y-fib-2">
                {tramos.map((tramo, indice) => {
                    const color = variante === "expresiva" ? COLORES_EXPRESIVA[indice % 2] : "text-trinity-azure";
                    const separador = indice < tramos.length - 1 ? " " : null;
                    // La experimental sube letra a letra (el resorte rebota como un back.out).
                    const piezas = variante === "experimental" ? Array.from(tramo) : [tramo];
                    return (
                        <Fragment key={`${tramo}-${indice}`}>
                            {reducido ? (
                                <span data-tramo={indice} className={cn("inline-block", color)}>
                                    {tramo}
                                </span>
                            ) : (
                                <span data-mascara className={cn("inline-block overflow-hidden", variante === "experimental" && "group relative")}>
                                    <span data-tramo={indice} className={cn("inline-block", color)}>
                                        {piezas.map((pieza, letra) => (
                                            <motion.span key={letra} data-pieza className="inline-block will-change-transform"
                                                initial={{ y: `calc(100% + ${subida}px)` }} animate={{ y: "0%" }} transition={transicion(indice, letra)}>
                                                {pieza}
                                            </motion.span>
                                        ))}
                                    </span>
                                    {variante === "experimental" && (
                                        <span aria-hidden="true" data-subrayado className={cn(SUBRAYADO, color)} />
                                    )}
                                </span>
                            )}
                            {separador}
                        </Fragment>
                    );
                })}
            </span>
        </h2>
    );
}
