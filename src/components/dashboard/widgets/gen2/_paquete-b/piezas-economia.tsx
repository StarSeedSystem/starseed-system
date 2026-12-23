"use client";
/**
 * Piezas de la familia económica (paquete B · Ola 0929): el glifo de la Semilla y la etiqueta
 * honesta de la beta (la cartera es de prueba: ninguna operación mueve valor real).
 */
import * as React from "react";
import { TestTubeDiagonal } from "lucide-react";
import { cn } from "@/lib/utils";
import { haloB, sombraB, tintaB } from "./piezas-b";

/** La Semilla: una almendra de luz con su brote. */
export function SemillaGlifo({ lado, color, className }: { lado: number; color: string; className?: string }) {
    const id = React.useId().replace(/:/g, "");
    return (
        <svg width={lado} height={lado} viewBox="0 0 48 48" aria-hidden className={cn("shrink-0 overflow-visible", className)}>
            <defs>
                <radialGradient id={`s${id}`} cx="38%" cy="32%" r="75%">
                    <stop offset="0%" stopColor={tintaB(color, 0.7)} />
                    <stop offset="55%" stopColor={color} />
                    <stop offset="100%" stopColor={sombraB(color, 0.4)} stopOpacity={0.9} />
                </radialGradient>
                <radialGradient id={`h${id}`}>
                    <stop offset="0%" stopColor={color} stopOpacity={0.45} />
                    <stop offset="100%" stopColor={color} stopOpacity={0} />
                </radialGradient>
            </defs>
            <circle cx={24} cy={27} r={22} fill={`url(#h${id})`} />
            <path d="M24 42c-8.5 0-13-6.4-13-13.2C11 19.6 17.6 12 24 8c6.4 4 13 11.6 13 20.8C37 35.6 32.5 42 24 42Z" fill={`url(#s${id})`} stroke="#fff" strokeOpacity={0.35} strokeWidth={0.8} />
            <path d="M24 36c0-6 0-10 4.5-15" fill="none" stroke="#0b1020" strokeOpacity={0.45} strokeWidth={1.6} strokeLinecap="round" />
            <path d="M28.2 21.5c2.6-.6 4.6.2 5.8 1.8-2.5 1-4.6.6-5.8-1.8Z" fill="#0b1020" fillOpacity={0.4} />
            <ellipse cx={19.5} cy={20} rx={3.2} ry={5.5} fill="#fff" fillOpacity={0.28} transform="rotate(-22 19.5 20)" />
        </svg>
    );
}

/** «Beta simulada»: la cartera de la beta no mueve valor real. */
export function EtiquetaBeta({ texto = "Beta simulada" }: { texto?: string }) {
    const motivo = "La cartera está en beta: los saldos son de prueba y ninguna operación mueve valor real.";
    return (
        <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full ss-redondo px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-violet-200"
            style={haloB("#a78bfa", 0.14, 0.45)} title={motivo} aria-label={`${texto}. ${motivo}`}>
            <TestTubeDiagonal className="size-3" aria-hidden /> {texto}
        </span>
    );
}
