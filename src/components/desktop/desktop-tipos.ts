// ESC1205A — Modelo puro de los tipos «vivos» del escritorio: ventana de
// cualquier cosa, ajustes rápidos y opciones inteligentes, con los formatos
// universales (icono · tarjeta · ventana · panel). Sin React ni DOM.

import type { DesktopIcon, DesktopWindowContentType, NewIconInput } from "./desktop-store";

export type DesktopFormato = "icono" | "tarjeta" | "ventana" | "panel";

export const FORMATOS: ReadonlyArray<{ id: DesktopFormato; etiqueta: string }> = [
    { id: "icono", etiqueta: "Icono" },
    { id: "tarjeta", etiqueta: "Tarjeta" },
    { id: "ventana", etiqueta: "Ventana" },
    { id: "panel", etiqueta: "Panel" },
];

/** Qué muestra un elemento «ventana»: otra neurona o cualquier contenido de ventana. */
export interface DesktopVentanaDestino {
    tipo: "control" | DesktopWindowContentType;
    /** id de neurona (control) o la misma referencia del contenido de la ventana. */
    ref: string;
    meta?: Record<string, string | undefined>;
}

/** Referencias estables: permiten recuperar el tipo si una versión vieja lo pierde. */
export const REF_AJUSTES = "ss:ajustes";
export const REF_SUGERENCIAS = "ss:sugerencias";

const TIPOS_DESTINO: ReadonlySet<string> = new Set([
    "control", "app", "file", "widget", "browser", "folder", "ajustes", "sugerencias",
]);

export function normalizarDestino(raw: unknown): DesktopVentanaDestino | undefined {
    if (!raw || typeof raw !== "object") return undefined;
    const r = raw as Record<string, unknown>;
    if (typeof r.tipo !== "string" || !TIPOS_DESTINO.has(r.tipo) || typeof r.ref !== "string") return undefined;
    const meta = r.meta && typeof r.meta === "object" ? (r.meta as Record<string, string | undefined>) : undefined;
    return { tipo: r.tipo as DesktopVentanaDestino["tipo"], ref: r.ref, ...(meta ? { meta } : {}) };
}

export function normalizarFormato(raw: unknown): DesktopFormato | undefined {
    return FORMATOS.find((f) => f.id === raw)?.id;
}

/** Formato efectivo: lo guardado antes de ESC1205A se deduce de su vista previa. */
export function formatoDeIcono(icon: Pick<DesktopIcon, "formato" | "viewMode">): DesktopFormato {
    return icon.formato ?? (icon.viewMode === "preview" ? "tarjeta" : "icono");
}

export function iconoDeVentana(destino: DesktopVentanaDestino, name: string, formato: DesktopFormato): NewIconInput {
    return {
        kind: "ventana",
        name,
        ventana: destino,
        formato,
        accent: destino.tipo === "control" ? "#10B981" : "#22D3EE",
    };
}
