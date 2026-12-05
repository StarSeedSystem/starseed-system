'use client';

// ESC1205A — Contenido vivo del escritorio. Reutiliza lo que ya existe: la
// ventana de control remoto, el centro de control y las sugerencias de
// Astraura. Todo se carga en diferido para no engordar el lienzo.

import React, { Suspense, lazy } from "react";
import { AppWindow, Lightbulb, MonitorSmartphone, SlidersHorizontal, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import type { DashboardWidget, WidgetType } from "@/components/dashboard/dashboard-types";
import { addIcon, useDesktopsState, type DesktopIcon } from "./desktop-store";
import { formatoDeIcono, type DesktopFormato } from "./desktop-tipos";

const Ajustes = lazy(() =>
    import("@/components/layout/trinity/tabs/quick-settings-tab").then((m) => ({ default: m.QuickSettingsTab })),
);
const Sugerencias = lazy(() =>
    import("@/components/dashboard/dashboard-ai-suggestions").then((m) => ({ default: m.DashboardAiSuggestions })),
);
const Contenido = lazy(() =>
    import("./desktop-window-content").then((m) => ({ default: m.DesktopWindowContent })),
);

const Cargando = <p className="p-3 text-[11px] text-muted-foreground">Cargando…</p>;

/** Abre la ventana flotante de control (la misma del resto del OS). */
export function abrirControlRemoto(neurona: string, nombre: string): void {
    void import("@/components/control-remoto/anfitrion-control").then((m) => m.abrirVentanaControl(neurona, nombre));
}

export function ControlRemotoAcceso({ neurona, nombre }: { neurona: string; nombre: string }): React.ReactElement {
    return (
        <div className="grid h-full place-items-center p-3 text-center">
            <div className="space-y-2">
                <MonitorSmartphone className="mx-auto size-6 text-emerald-300" />
                <button
                    type="button"
                    onClick={() => abrirControlRemoto(neurona, nombre)}
                    className="min-h-[44px] cursor-pointer rounded-full border border-emerald-300/40 bg-emerald-400/10 px-4 text-[12px] font-bold text-emerald-100 transition-colors duration-200 hover:bg-emerald-400/20"
                >
                    Controlar {nombre}
                </button>
            </div>
        </div>
    );
}

export function AjustesRapidos(): React.ReactElement {
    return (
        <div className="h-full w-full overflow-y-auto p-3">
            <Suspense fallback={Cargando}><Ajustes /></Suspense>
        </div>
    );
}

/** Opciones inteligentes: Astraura recibe el escritorio y lo que está abierto. */
export function SugerenciasEscritorio({ desktopId }: { desktopId: string }): React.ReactElement {
    const desktop = useDesktopsState().desktops.find((d) => d.id === desktopId);
    const abiertas = (desktop?.windows ?? [])
        .filter((w) => w.contentRef.type !== "sugerencias")
        .map((w) => w.contentRef.name ?? w.contentRef.ref)
        .slice(0, 8);
    // El componente de Astraura solo lee `widget_type` de cada widget.
    const widgets = (desktop?.icons ?? [])
        .filter((i) => i.kind === "widget" && i.refId)
        .map((i) => ({ widget_type: i.refId as WidgetType }) as DashboardWidget);
    const contexto = `${desktop?.name ?? "Escritorio"}${abiertas.length ? ` · abierto ahora: ${abiertas.join(", ")}` : ""}`;
    return (
        <div className="h-full w-full overflow-y-auto p-2">
            <Suspense fallback={Cargando}>
                <Sugerencias
                    key={contexto}
                    widgets={widgets}
                    dashboardName={contexto}
                    onAddWidget={(type) => { addIcon(desktopId, { kind: "widget", refId: type, name: String(type).replace(/_/g, " "), viewMode: "preview" }); }}
                />
            </Suspense>
        </div>
    );
}

// ── Tarjeta · ventana · panel sobre el lienzo ────────────────────
const MEDIDAS: Record<Exclude<DesktopFormato, "icono">, { w: number; h: number }> = {
    tarjeta: { w: 236, h: 146 },
    ventana: { w: 377, h: 233 },
    panel: { w: 233, h: 377 },
};

const ICONOS: Record<"ventana" | "ajustes" | "sugerencias", LucideIcon> = {
    ventana: AppWindow,
    ajustes: SlidersHorizontal,
    sugerencias: Lightbulb,
};

function CuerpoVivo({ icon, desktopId, formato }: { icon: DesktopIcon; desktopId?: string; formato: DesktopFormato }): React.ReactElement | null {
    if (icon.kind === "ajustes") {
        if (formato !== "tarjeta") return <AjustesRapidos />;
        return <p className="p-3 text-[11px] text-muted-foreground">Tema, sincronización, rendimiento y Astraura. Abre para ajustar.</p>;
    }
    if (icon.kind === "sugerencias") return desktopId ? <SugerenciasEscritorio desktopId={desktopId} /> : null;
    const destino = icon.ventana;
    if (!destino) return <p className="p-3 text-[11px] text-muted-foreground">Esta ventana perdió su destino. Elimínala y vuelve a añadirla.</p>;
    if (destino.tipo === "control") return <ControlRemotoAcceso neurona={destino.ref} nombre={icon.name} />;
    if (formato === "tarjeta" || !desktopId) {
        return <p className="p-3 text-[11px] text-muted-foreground">Abre para ver «{icon.name}» en su ventana.</p>;
    }
    return (
        <Suspense fallback={Cargando}>
            <Contenido
                desktopId={desktopId}
                win={{
                    id: `vivo-${icon.id}`,
                    contentRef: { type: destino.tipo, ref: destino.ref, name: icon.name, meta: destino.meta },
                    x: 0, y: 0, w: MEDIDAS[formato as "ventana"].w, h: MEDIDAS[formato as "ventana"].h,
                    z: 1, minimized: false, maximized: false,
                }}
            />
        </Suspense>
    );
}

/** El cuerpo no arrastra ni abre: así sus botones funcionan. Se arrastra por la cabecera. */
const aislar = (e: React.SyntheticEvent) => e.stopPropagation();

export function ElementoVivo({ icon, desktopId, selected, accent }: {
    icon: DesktopIcon; desktopId?: string; selected: boolean; accent: string;
}): React.ReactElement {
    const formato = formatoDeIcono(icon) as Exclude<DesktopFormato, "icono">;
    const dims = MEDIDAS[formato];
    const Icono = ICONOS[icon.kind as keyof typeof ICONOS] ?? AppWindow;
    return (
        <div
            data-testid="elemento-vivo"
            data-formato={formato}
            style={{ width: dims.w, height: dims.h }}
            className={cn(
                "flex max-w-[calc(100vw-48px)] flex-col overflow-hidden rounded-2xl border bg-black/45 shadow-xl backdrop-blur-xl transition-colors duration-200",
                selected ? "border-sky-300/70 ring-2 ring-sky-300/50" : "border-white/12 hover:border-white/25",
            )}
        >
            <div className="flex shrink-0 cursor-pointer items-center gap-1.5 border-b border-white/10 px-2.5 py-1.5">
                <Icono className="size-3.5 shrink-0" style={{ color: accent }} />
                <span className="truncate text-[11px] font-bold text-white">{icon.name}</span>
            </div>
            <div
                className="relative min-h-0 flex-1 overflow-auto"
                onPointerDown={aislar}
                onClick={aislar}
                onDoubleClick={aislar}
                onKeyDown={aislar}
            >
                <CuerpoVivo icon={icon} desktopId={desktopId} formato={formato} />
            </div>
        </div>
    );
}
