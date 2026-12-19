// src/lib/creacion/adaptadores.tsx
// Adaptadores perezosos: cada herramienta dispersa se pinta dentro del Centro de Creación.
// Módulo puro de cliente: usa next/dynamic (ssr: false) para importar solo cuando hace falta.

import dynamic from "next/dynamic";

type AdaptadorCargador = () => Promise<{ default: React.ComponentType<unknown> }>;

export interface AdaptadorCreacion {
    readonly id: string;
    readonly cargar: AdaptadorCargador;
}

const ADAPTADORES: readonly AdaptadorCreacion[] = [
    { id: "estudio", cargar: () => import("@/components/estudio/DesignStudio").then((m) => ({ default: m.DesignStudio })) },
    { id: "design-canvas", cargar: () => import("@/components/design-canvas/DesignIntegrationCanvas").then((m) => ({ default: m.DesignIntegrationCanvas })) },
    { id: "pizarra", cargar: () => import("@/components/canvas/canvas-board").then((m) => ({ default: m.CanvasBoard })) },
    { id: "pizarras", cargar: () => import("@/components/canvas/canvas-board").then((m) => ({ default: m.CanvasBoard })) },
    { id: "protomolecula", cargar: () => import("@/components/protomolecula/panel-protomolecula").then((m) => ({ default: m.PanelProtomoleculaAutonomo })) },
    { id: "escena", cargar: () => import("@/components/vivo/espacial/lanzador-escenas").then((m) => ({ default: m.LanzadorEscenas })) },
    { id: "tabla", cargar: () => import("@/components/vivo/tabla/lista-tablas").then((m) => ({ default: m.ListaTablas })) },
    { id: "convertir", cargar: () => import("@/components/conversion/conversor").then((m) => ({ default: m.Conversor })) },
    { id: "documento", cargar: () => import("@/components/vivo/documento/pagina-documento").then((m) => ({ default: m.PaginaDocumento })) },
    { id: "presentacion", cargar: () => import("@/components/vivo/presentacion/pagina-presentacion").then((m) => ({ default: m.PaginaPresentacion })) },
    { id: "lienzo", cargar: () => import("@/components/creation/lienzo-composer").then((m) => ({ default: m.LienzoComposer })) },
    { id: "publicar", cargar: () => import("@/components/creation/quick-publisher").then((m) => ({ default: m.QuickPublisher })) },
    { id: "fragua", cargar: () => import("@/components/creation/global-forge-host").then((m) => ({ default: m.WidgetForgeDialog })) },
    { id: "editor", cargar: () => import("@/components/layout/universal-editor").then((m) => ({ default: m.UniversalEditor })) },
];

const adaptadorMap = new Map(ADAPTADORES.map((a) => [a.id, a]));

export function obtenerAdaptador(id: string): AdaptadorCreacion | undefined {
    return adaptadorMap.get(id.toLowerCase());
}

export function tieneAdaptador(id: string): boolean {
    return adaptadorMap.has(id.toLowerCase());
}

export function idsConAdaptador(): string[] {
    return Array.from(adaptadorMap.keys());
}

export function crearComponentePerezoso(id: string) {
    const adaptador = obtenerAdaptador(id);
    if (!adaptador) return null;
    return dynamic(adaptador.cargar, {
        ssr: false,
        loading: () => (
            <div className="flex h-64 w-full items-center justify-center rounded-2xl border border-white/10 bg-white/[0.02]">
                <span className="text-white/40">Cargando…</span>
            </div>
        ),
    });
}
