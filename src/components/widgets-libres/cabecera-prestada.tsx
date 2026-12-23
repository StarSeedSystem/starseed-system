"use client";
/**
 * CabeceraPrestada (EST1222W): título para los widgets que no llevan ninguno (calculadora, lanzador…).
 * Solo aparece si en ese widget se elige una composición; sin ella el cuerpo ocupa todo, como siempre.
 */
import * as React from "react";
import { Atom, Calculator, LayoutGrid, Sparkles, type LucideIcon } from "lucide-react";
import { useMarcoUnificado } from "@/components/dashboard/kit/contexto-marco";
import { getManifest } from "@/components/dashboard/widget-manifest";
import { useDisenoInterior } from "@/components/widgets-estilos/contexto-estilo";
import { esComposicion } from "@/lib/widgets/estilos/catalogo";
import { CabeceraMarco, ESPACIADO_MARCO } from "./marco-unificado";

const ICONOS: Readonly<Record<string, LucideIcon>> = { CALCULATOR: Calculator, APP_LAUNCHER: LayoutGrid, RESPUESTA_VIVA: Sparkles, PROTOMOLECULA: Atom };

export function CabeceraPrestada({ tipo, children }: { tipo: Parameters<typeof getManifest>[0]; children: React.ReactNode }) {
    const marco = useMarcoUnificado();
    const composicion = useDisenoInterior(tipo);
    if (!marco || marco.base === "micro" || !composicion || !esComposicion(composicion)) return <>{children}</>;
    const ficha = getManifest(tipo);
    return (
        <div className="flex h-full min-h-0 w-full flex-col">
            <CabeceraMarco titulo={ficha?.label ?? tipo} icono={ICONOS[tipo]} acento={marco.acento} base={marco.base} horizontal={marco.horizontal} espaciado={ESPACIADO_MARCO[marco.base]} />
            <div className="relative min-h-0 flex-1">{children}</div>
        </div>
    );
}
