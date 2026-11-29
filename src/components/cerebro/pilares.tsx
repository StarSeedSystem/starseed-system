"use client";

/**
 * Pilares del cerebro (CB1013A): los 7 botones principales de la sección.
 *
 * Contrato: architecture/cerebros-fusion-telepatia.md §3.
 * - Memorias, Habilidades, Contexto, Neuronas, Personalidades, Conectores y Procesos activos.
 * - El texto NUNCA se corta: rejilla que se adapta al ancho (cada botón ≥ 10,5 rem), el título
 *   en su propia línea a todo el ancho y partiendo solo entre palabras, la descripción entera.
 *   Nada de `truncate`, `line-clamp` ni `whitespace-nowrap` (lo vigila textos-no-cortados.test.ts).
 */

import { useRef, type ComponentType, type KeyboardEvent } from "react";
import { Activity, Check, Cpu, Drama, FileText, Plug, Sparkles, Wand2 } from "lucide-react";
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

/** Resumen real de la cuenta para el pilar principal; jamás se inventa. */
export interface ResumenNeuronas {
    total: number;
    enLinea: number;
    aparatos: number;
}

export interface VistaPilar {
    id: string;
    label: string;
}

/** Vistas de Memoria: son las mismas que ya entiende `MemoryViews` (`?mview=`). */
export const VISTAS_MEMORIA: readonly VistaPilar[] = [
    { id: "lista", label: "Lista" },
    { id: "2d", label: "2D" },
    { id: "3d", label: "3D" },
    { id: "4d", label: "4D" },
    { id: "fuentes", label: "Fuentes" },
];

/**
 * Barra de vistas del pilar activo (CER1128B). Memoria tiene sub-vistas reales
 * y controladas; los demás pilares muestran su vista única para no ofrecer
 * pestañas que no cambien nada.
 */
export function vistasDePilar(pilar: Pilar): readonly VistaPilar[] {
    return pilar === "memoria" ? VISTAS_MEMORIA : [{ id: "resumen", label: "Resumen" }];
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

export interface RejillaPilaresProps {
    activo: Pilar;
    onElegir: (p: Pilar) => void;
    /** Sin cerebro elegido, los pilares que lo piden se ven atenuados (siguen pulsables). */
    hayCerebro: boolean;
    /** Contadores reales opcionales (nunca inventados): p. ej. { memoria: 2 }. */
    contadores?: Partial<Record<Pilar, number>>;
    /** Resumen real de la cuenta para el pilar principal (nunca inventado). */
    resumenNeuronas?: ResumenNeuronas | null;
}

const TECLAS_NAV = ["ArrowRight", "ArrowLeft", "ArrowDown", "ArrowUp", "Home", "End"];

interface TarjetaPilarProps {
    p: DefinicionPilar;
    activo: boolean;
    atenuado: boolean;
    cuenta?: number;
    resumen?: ResumenNeuronas | null;
    principal?: boolean;
    className?: string;
    onElegir: (p: Pilar) => void;
}

function TarjetaPilar({ p, activo, atenuado, cuenta, resumen, principal, className, onElegir }: TarjetaPilarProps) {
    const Icono = p.icono;
    return (
        <button
            type="button"
            data-pilar={p.id}
            onClick={() => onElegir(p.id)}
            aria-pressed={activo}
            aria-current={activo ? "page" : undefined}
            tabIndex={activo ? 0 : -1}
            title={`${p.etiqueta}: ${p.descripcion}`}
            className={cn(
                "group flex min-w-0 cursor-pointer flex-col gap-2 rounded-xl border p-4 text-left transition-all",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 focus-visible:ring-offset-2 focus-visible:ring-offset-black",
                activo ? ACENTO[p.acento].activo : "border-white/10 bg-black/20 hover:bg-white/[0.04]",
                atenuado && !activo && "opacity-60",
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
                {activo && <Check className="ml-auto h-4 w-4 text-white/70" aria-hidden />}
            </span>
            <span className="break-normal text-sm font-semibold leading-snug text-white/90 [hyphens:none]">{p.etiqueta}</span>
            <span className="break-normal text-xs leading-relaxed text-white/55 [hyphens:none]">{p.descripcion}</span>
            {principal && resumen && (
                <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-white/60">
                    <span className="font-semibold text-white/80">
                        {resumen.total} {resumen.total === 1 ? "neurona" : "neuronas"}
                    </span>
                    <span aria-hidden>·</span>
                    <span>{resumen.enLinea} en línea</span>
                    <span aria-hidden>·</span>
                    <span>{resumen.aparatos} {resumen.aparatos === 1 ? "aparato" : "aparatos"}</span>
                </span>
            )}
        </button>
    );
}

export function RejillaPilares({ activo, onElegir, hayCerebro, contadores, resumenNeuronas }: RejillaPilaresProps) {
    const rejillaRef = useRef<HTMLDivElement>(null);

    // Roving tabindex: ← → ↑ ↓ Inicio/Fin mueven el foco y eligen el pilar.
    const moverFoco = (e: KeyboardEvent<HTMLDivElement>) => {
        if (!TECLAS_NAV.includes(e.key)) return;
        const nodos = Array.from(rejillaRef.current?.querySelectorAll<HTMLButtonElement>("[data-pilar]") ?? []);
        if (nodos.length === 0) return;
        const actual = nodos.findIndex((n) => n === document.activeElement);
        let siguiente = actual;
        if (e.key === "ArrowRight" || e.key === "ArrowDown") siguiente = actual < 0 ? 0 : (actual + 1) % nodos.length;
        else if (e.key === "ArrowLeft" || e.key === "ArrowUp") siguiente = actual <= 0 ? nodos.length - 1 : actual - 1;
        else if (e.key === "Home") siguiente = 0;
        else if (e.key === "End") siguiente = nodos.length - 1;
        e.preventDefault();
        const destino = nodos[siguiente];
        destino?.focus();
        const id = destino?.getAttribute("data-pilar");
        if (id) onElegir(id as Pilar);
    };

    const principal = PILARES.find((p) => p.id === "neuronas") ?? PILARES[0];
    const otros = PILARES.filter((p) => p.id !== principal.id);

    return (
        <div
            ref={rejillaRef}
            role="group"
            aria-label="Secciones del cerebro"
            onKeyDown={moverFoco}
            className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3"
        >
            <TarjetaPilar
                p={principal}
                activo={activo === principal.id}
                atenuado={principal.pideCerebro && !hayCerebro}
                cuenta={contadores?.[principal.id]}
                resumen={resumenNeuronas}
                principal
                className="sm:col-span-2 lg:col-span-3"
                onElegir={onElegir}
            />
            {otros.map((p) => (
                <TarjetaPilar
                    key={p.id}
                    p={p}
                    activo={activo === p.id}
                    atenuado={p.pideCerebro && !hayCerebro}
                    cuenta={contadores?.[p.id]}
                    onElegir={onElegir}
                />
            ))}
        </div>
    );
}
