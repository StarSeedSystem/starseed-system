"use client";

/**
 * Pilares del cerebro (CB1013A · CER1128B): los 7 botones principales de la sección.
 *
 * Contrato: architecture/cerebros-fusion-telepatia.md §3 y dirección 1128.
 * - Memorias, Habilidades, Contexto, Neuronas, Personalidades, Conectores y Procesos activos.
 * - Neuronas es el pilar principal: rejilla sin huérfanos (5 columnas ≥1024: Neuronas 2×2 y
 *   los otros 6 en 3×2; 2 columnas de 640 a 1023; 1 columna con el principal arriba).
 * - El texto NUNCA se corta: descripción entera, sin `truncate`, `line-clamp` ni `whitespace-nowrap`
 *   (lo vigila textos-no-cortados.test.ts). Estado activo inequívoco y flechas (roving tabindex).
 */

import type { ComponentType, KeyboardEvent } from "react";
import { Activity, Check, Cpu, Drama, FileText, Plug, SlidersHorizontal, Sparkles, Wand2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export type Pilar = "memoria" | "habilidades" | "contexto" | "neuronas" | "egos" | "conectores" | "procesos";

type Acento = "cyan" | "violet" | "amber" | "emerald" | "fuchsia" | "sky" | "rose";

export interface DefinicionPilar {
    id: Pilar;
    etiqueta: string;
    descripcion: string;
    icono: ComponentType<{ className?: string }>;
    acento: Acento;
    /** ¿Necesita un cerebro elegido? (Neuronas y Procesos son de la cuenta.) */
    pideCerebro: boolean;
}

export const PILARES: DefinicionPilar[] = [
    { id: "neuronas", etiqueta: "Neuronas", descripcion: "Tus aparatos como cerebro y servidor: órganos 2D/3D/4D, presencia y permisos.", icono: Cpu, acento: "emerald", pideCerebro: false },
    { id: "memoria", etiqueta: "Memorias", descripcion: "Archivos .md y sus fuentes: dónde se guardan y cómo se sincronizan.", icono: FileText, acento: "cyan", pideCerebro: true },
    { id: "habilidades", etiqueta: "Habilidades", descripcion: "El programa de soul.md: skills, plugins, claves, permisos y agentes.", icono: Wand2, acento: "violet", pideCerebro: true },
    { id: "contexto", etiqueta: "Contexto", descripcion: "Los sentidos: proveedor por sentido, fuentes externas y emociones.", icono: Sparkles, acento: "amber", pideCerebro: true },
    { id: "egos", etiqueta: "Personalidades", descripcion: "Identidades ego.md que piensan con este cerebro.", icono: Drama, acento: "fuchsia", pideCerebro: true },
    { id: "conectores", etiqueta: "Conectores", descripcion: "Servicios, integraciones, MCP, canales y cuentas externas de este cerebro.", icono: Plug, acento: "sky", pideCerebro: true },
    { id: "procesos", etiqueta: "Procesos activos", descripcion: "Agentes, sueños, descargas, apps en segundo plano y el uso real de cada servidor.", icono: Activity, acento: "rose", pideCerebro: false },
];

export const IDS_PILARES: readonly Pilar[] = PILARES.map((p) => p.id);

/** El pilar pedido en la URL (`?tab=`), o null. Acepta los ids de siempre. */
export function pilarDesdeUrl(valor: string | null): Pilar | null {
    return valor && (IDS_PILARES as readonly string[]).includes(valor) ? (valor as Pilar) : null;
}

const ACENTO: Record<Acento, { caja: string; activo: string }> = {
    cyan: { caja: "bg-cyan-500/15 text-cyan-300", activo: "border-cyan-400/50 bg-cyan-500/[0.08] shadow-[0_0_14px_rgba(34,211,238,0.15)]" },
    violet: { caja: "bg-violet-500/15 text-violet-300", activo: "border-violet-400/50 bg-violet-500/[0.08] shadow-[0_0_14px_rgba(167,139,250,0.15)]" },
    amber: { caja: "bg-amber-500/15 text-amber-300", activo: "border-amber-400/50 bg-amber-500/[0.08] shadow-[0_0_14px_rgba(251,191,36,0.15)]" },
    emerald: { caja: "bg-emerald-500/15 text-emerald-300", activo: "border-emerald-400/50 bg-emerald-500/[0.08] shadow-[0_0_14px_rgba(52,211,153,0.15)]" },
    fuchsia: { caja: "bg-fuchsia-500/15 text-fuchsia-300", activo: "border-fuchsia-400/50 bg-fuchsia-500/[0.08] shadow-[0_0_14px_rgba(232,121,249,0.15)]" },
    sky: { caja: "bg-sky-500/15 text-sky-300", activo: "border-sky-400/50 bg-sky-500/[0.08] shadow-[0_0_14px_rgba(56,189,248,0.15)]" },
    rose: { caja: "bg-rose-500/15 text-rose-300", activo: "border-rose-400/50 bg-rose-500/[0.08] shadow-[0_0_14px_rgba(251,113,133,0.15)]" },
};

export interface ResumenNeuronas {
    total: number;
    enLinea: number;
    aparatos: number;
}

export interface RejillaPilaresProps {
    activo: Pilar;
    onElegir: (p: Pilar) => void;
    /** Sin cerebro elegido, los pilares que lo piden se ven atenuados (siguen pulsables). */
    hayCerebro: boolean;
    /** Contadores reales opcionales (nunca inventados): p. ej. { memoria: 2 }. */
    contadores?: Partial<Record<Pilar, number>>;
    /** Resumen real del pilar principal Neuronas (nunca inventado). */
    resumenNeuronas?: ResumenNeuronas | null;
}

export interface VistaPilar {
    id: string;
    etiqueta: string;
    icono: ComponentType<{ className?: string }>;
}

export interface FranjaContextoPilarProps {
    pilar: DefinicionPilar;
    /** Vistas reales del pilar activo (vacío si el pilar no tiene sub-vistas). */
    vistas?: readonly VistaPilar[];
    vistaActiva?: string;
    onVistaChange?: (id: string) => void;
    /** Frase explicativa plegable; ya no ocupa una franja propia. */
    ayuda?: string;
    onAbrirAjustes: () => void;
}

/** Roving tabindex: ← → ↑ ↓ Inicio/Fin mueven el foco y eligen el pilar. */
function moverFocoPilar(onElegir: (p: Pilar) => void) {
    return (e: KeyboardEvent<HTMLDivElement>) => {
        const NAV = ["ArrowRight", "ArrowLeft", "ArrowDown", "ArrowUp", "Home", "End"];
        if (!NAV.includes(e.key)) return;
        const nodos = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>("[data-pilar]"));
        if (!nodos.length) return;
        const actual = nodos.findIndex((n) => n === document.activeElement);
        let siguiente = actual;
        if (e.key === "Home") siguiente = 0;
        else if (e.key === "End") siguiente = nodos.length - 1;
        else {
            const paso = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : -1;
            siguiente = actual < 0 ? 0 : (actual + paso + nodos.length) % nodos.length;
        }
        e.preventDefault();
        const destino = nodos[siguiente];
        destino?.focus();
        const id = destino?.getAttribute("data-pilar") as Pilar | null;
        if (id) onElegir(id);
    };
}

function BotonPilar({
    p, esActivo, atenuado, cuenta, principal, resumen, onElegir, className,
}: {
    p: DefinicionPilar;
    esActivo: boolean;
    atenuado: boolean;
    cuenta?: number;
    principal?: boolean;
    resumen?: ResumenNeuronas | null;
    onElegir: (p: Pilar) => void;
    className?: string;
}) {
    const Icono = p.icono;
    return (
        <button
            type="button"
            data-pilar={p.id}
            onClick={() => onElegir(p.id)}
            aria-pressed={esActivo}
            aria-current={esActivo ? "page" : undefined}
            tabIndex={esActivo ? 0 : -1}
            title={`${p.etiqueta}: ${p.descripcion}`}
            className={cn(
                "group flex min-w-0 cursor-pointer flex-col gap-2 rounded-xl border p-4 text-left transition-all",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60",
                esActivo ? ACENTO[p.acento].activo : "border-white/10 bg-black/20 hover:bg-white/[0.04]",
                atenuado && "opacity-60",
                principal && "h-full",
                className,
            )}
        >
            <span className="flex items-center gap-2">
                <span className={cn("rounded-lg p-2", ACENTO[p.acento].caja)}>
                    <Icono className="h-5 w-5" />
                </span>
                {typeof cuenta === "number" && (
                    <span className="rounded-full border border-white/15 px-2 py-0.5 text-[11px] tabular-nums text-white/70">{cuenta}</span>
                )}
                {esActivo && <Check className="ml-auto h-4 w-4 text-white/70" aria-hidden />}
            </span>
            <span className="break-normal text-sm font-semibold leading-snug text-white/90 [hyphens:none]">{p.etiqueta}</span>
            <span className="text-xs leading-relaxed text-white/55">{p.descripcion}</span>
            {principal && resumen && (
                <span className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-1 pt-1 text-[11px] text-white/60">
                    <span><strong className="font-semibold tabular-nums text-white/85">{resumen.total}</strong> neuronas</span>
                    <span><strong className="font-semibold tabular-nums text-emerald-300">{resumen.enLinea}</strong> en línea</span>
                    <span><strong className="font-semibold tabular-nums text-white/85">{resumen.aparatos}</strong> aparatos</span>
                </span>
            )}
        </button>
    );
}

export function RejillaPilares({ activo, onElegir, hayCerebro, contadores, resumenNeuronas }: RejillaPilaresProps) {
    return (
        <div
            role="group"
            aria-label="Secciones del cerebro"
            onKeyDown={moverFocoPilar(onElegir)}
            className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5"
        >
            <BotonPilar
                p={PILARES[0]}
                esActivo={activo === PILARES[0].id}
                atenuado={PILARES[0].pideCerebro && !hayCerebro}
                cuenta={contadores?.[PILARES[0].id]}
                onElegir={onElegir}
                principal
                resumen={resumenNeuronas}
                className="sm:col-span-2 lg:col-span-2 lg:row-span-2"
            />
            {PILARES.slice(1).map((p) => (
                <BotonPilar
                    key={p.id}
                    p={p}
                    esActivo={activo === p.id}
                    atenuado={p.pideCerebro && !hayCerebro}
                    cuenta={contadores?.[p.id]}
                    onElegir={onElegir}
                />
            ))}
        </div>
    );
}

/** Una sola franja bajo los pilares: vistas reales a la izquierda y ajustes a la derecha. */
export function FranjaContextoPilar({
    pilar, vistas = [], vistaActiva, onVistaChange, ayuda, onAbrirAjustes,
}: FranjaContextoPilarProps) {
    const moverVista = (e: KeyboardEvent<HTMLDivElement>) => {
        const NAV = ["ArrowRight", "ArrowLeft", "Home", "End"];
        if (!NAV.includes(e.key) || !vistas.length) return;
        const nodos = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>("[data-vista]"));
        if (!nodos.length) return;
        const actual = nodos.findIndex((n) => n === document.activeElement);
        let siguiente = actual;
        if (e.key === "Home") siguiente = 0;
        else if (e.key === "End") siguiente = nodos.length - 1;
        else {
            const paso = e.key === "ArrowRight" ? 1 : -1;
            siguiente = actual < 0 ? 0 : (actual + paso + nodos.length) % nodos.length;
        }
        e.preventDefault();
        const destino = nodos[siguiente];
        destino?.focus();
        const id = destino?.getAttribute("data-vista");
        if (id) onVistaChange?.(id);
    };

    return (
        <div className="flex flex-col gap-2 rounded-xl border border-white/10 bg-black/20 px-3 py-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1.5">
                {vistas.length > 0 && (
                    <div
                        role="tablist"
                        aria-label={`Vistas de ${pilar.etiqueta}`}
                        onKeyDown={moverVista}
                        className="flex flex-wrap items-center gap-1"
                    >
                        {vistas.map((v) => {
                            const Icono = v.icono;
                            const activa = v.id === vistaActiva;
                            return (
                                <button
                                    key={v.id}
                                    type="button"
                                    role="tab"
                                    aria-selected={activa}
                                    tabIndex={activa ? 0 : -1}
                                    data-vista={v.id}
                                    onClick={() => onVistaChange?.(v.id)}
                                    className={cn(
                                        "inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50",
                                        activa ? "bg-cyan-500/20 text-cyan-200" : "text-white/55 hover:bg-white/5 hover:text-white/80",
                                    )}
                                >
                                    <Icono className="h-3.5 w-3.5" /> {v.etiqueta}
                                </button>
                            );
                        })}
                    </div>
                )}
                {ayuda && (
                    <details className="min-w-0">
                        <summary className="cursor-pointer list-none text-[11px] text-white/45 hover:text-white/70">
                            ¿Cómo se conectan los pilares?
                        </summary>
                        <p className="mt-1 max-w-prose text-[11px] leading-relaxed text-white/55">{ayuda}</p>
                    </details>
                )}
            </div>
            <Button
                size="sm"
                variant="outline"
                className="shrink-0 gap-1.5 border-white/15 text-white/80 cursor-pointer whitespace-normal h-auto"
                onClick={onAbrirAjustes}
                title={`Abrir los ajustes de ${pilar.etiqueta}`}
            >
                <SlidersHorizontal className="w-4 h-4" />
                Ajustes de {pilar.etiqueta}
            </Button>
        </div>
    );
}
