'use client';

// ════════════════════════════════════════════════════════════════
// StarSeed OS — Desktop Store (Escritorios ilimitados por perfil)
// ----------------------------------------------------------------
// Modelo + persistencia soberana de los ESCRITORIOS del usuario:
//   • localStorage `starseed.desktops.v1` es la FUENTE DE VERDAD.
//   • Espejo best-effort en la cuenta (Supabase user_settings.prefs.desktops)
//     imitando el patrón NO invasivo de src/lib/dashboards-sync.ts:
//     local manda; la nube es red de seguridad (restaura SOLO si vacío).
//   • SSR-safe vía useSyncExternalStore + snapshot vacío estable.
//   • Lienzo Universal: los iconos REFERENCIAN entidades (apps del
//     catálogo, widgets del registry, recursos de la Biblioteca) por id,
//     nunca las copian.
// ════════════════════════════════════════════════════════════════

import { useSyncExternalStore, useEffect } from "react";
import { createClient } from "@/utils/supabase/client";
import { mergeUserPrefs } from "@/lib/sync/user-prefs";
import { geometriaVentana } from "@/lib/design/composicion";
import { WIDGET_MANIFEST } from "@/components/dashboard/widget-manifest";
import {
    REF_AJUSTES, REF_SUGERENCIAS, normalizarDestino, normalizarFormato,
    type DesktopFormato, type DesktopVentanaDestino,
} from "./desktop-tipos";
import { emitirAccionVentana } from "@/lib/navegacion";

// ── Tipos del modelo ─────────────────────────────────────────────
export type DesktopIconKind =
    | "app" | "file" | "folder" | "widget" | "link"
    | "ventana" | "ajustes" | "sugerencias";
export type DesktopIconSize = "sm" | "md" | "lg";
export type DesktopIconViewMode = "icon" | "preview";

/**
 * Apariencia personalizable de un widget (icono en vista previa viva o
 * ventana). Todo opcional: sin `appearance`, el widget usa el cristal por
 * defecto del sistema. Aditivo — no afecta a apps/archivos/folders.
 */
export interface DesktopWidgetAppearance {
    /** Opacidad del fondo cristal (0.2..1). */
    opacity?: number;
    /** Tinte hex sobre el cristal (sustituye al accent por defecto). */
    tint?: string;
    /** Radio de esquina en px (12..32). */
    radius?: number;
}

/**
 * Huella en celdas de rejilla para widgets con vista previa (1x1..4x4).
 * Independiente de DesktopIconSize (que sigue rigiendo el tile clásico).
 */
export interface DesktopWidgetSpan {
    cols: 1 | 2 | 3 | 4;
    rows: 1 | 2 | 3 | 4;
}

export interface DesktopIcon {
    id: string;
    kind: DesktopIconKind;
    /** Referencia a la Entidad Única: id de app del catálogo, widget_type, id de recurso… */
    refId?: string;
    /** URL para kind 'file' | 'link'. */
    url?: string;
    name: string;
    /** Icono oficial (p. ej. /app-icons/*.png). Si falla, cae a Lucide/iniciales. */
    iconUrl?: string;
    /** Posición como FRACCIÓN 0..1 del lienzo de iconos. */
    x: number;
    y: number;
    size: DesktopIconSize;
    /**
     * El usuario fijó EL TAMAÑO DE ESTE icono a mano (menú «Tamaño»). Manda
     * sobre el tamaño del escritorio; sin la marca, el ajuste global se aplica
     * también a los escritorios antiguos que no tenían tamaño individual.
     */
    sizeExplicit?: boolean;
    viewMode: DesktopIconViewMode;
    /** Formato universal (ESC1205A). Ausente → se deduce de `viewMode`. */
    formato?: DesktopFormato;
    /** Kind 'ventana': qué muestra. Solo la referencia, nunca una copia. */
    ventana?: DesktopVentanaDestino;
    accent?: string;
    /** Pista de ContentKind para 'file' (image, video, pdf…). */
    fileKind?: string;
    /** Miniatura opcional (URL) para archivos: imagen, portada de vídeo/pdf… */
    thumbUrl?: string;
    /** Texto embebido para notas rápidas ('file' con fileKind 'note'). */
    text?: string;
    /** Marca temporal de creación (ms) — habilita ordenar por fecha. */
    createdAt?: number;
    /**
     * Folders: contenido. Desde v1.1 admite ANIDAR folders (ramificación
     * jerárquica ilimitada). Retrocompatible: el contenido antiguo se conserva.
     */
    children?: DesktopIcon[];
    /** Widgets: apariencia personalizada del cristal (v1.2, opcional). */
    appearance?: DesktopWidgetAppearance;
    /** Widgets con preview: huella en celdas 1x1..4x4 (v1.2, opcional). */
    widgetSpan?: DesktopWidgetSpan;
    /**
     * PÁGINA del escritorio en la que vive el icono (v1.4 · Adenda 69 · H-3).
     * 0-based. AUSENTE = página 0 ⇒ un escritorio guardado ANTES de las páginas
     * carga entero como una sola pantalla, sin migración ni pérdida.
     */
    page?: number;
}

export type DesktopWindowContentType =
    | "app" | "file" | "widget" | "browser" | "folder" | "ajustes" | "sugerencias";

export interface DesktopWindowContentRef {
    type: DesktopWindowContentType;
    /** app id · widget_type · url de archivo · url inicial · id de icono folder. */
    ref: string;
    name?: string;
    meta?: Record<string, string | undefined>;
}

export interface DesktopWindowRect { x: number; y: number; w: number; h: number; }

export interface DesktopWindow extends DesktopWindowRect {
    id: string;
    contentRef: DesktopWindowContentRef;
    z: number;
    minimized: boolean;
    maximized: boolean;
    /**
     * Pantalla COMPLETA (Adenda 68 · B-3): la ventana sale de la capa del
     * lienzo y cubre el viewport entero (incluida la barra superior del
     * escritorio). Distinto de `maximized`, que sigue respetando la barra.
     * Opcional → un escritorio guardado sin este campo carga igual.
     */
    fullscreen?: boolean;
    /** Rect previo para restaurar al des-maximizar / salir de pantalla completa. */
    prev?: DesktopWindowRect;
}

/**
 * Mosaico (pantalla dividida) del escritorio — Adenda 68 · B-3.
 * Modelo columnas → filas: admite CUALQUIER número de ventanas y divisores
 * arrastrables que reparten el espacio (colFr entre columnas, rowFr entre las
 * filas de cada columna). Todo opcional: un escritorio guardado SIN `tiling`
 * sigue cargando y comportándose exactamente igual (ventanas libres).
 */
export interface DesktopTiling {
    /** Ids de ventana por columna; cada columna es una pila de filas. */
    cols: string[][];
    /** Fracción de ancho de cada columna (misma longitud que `cols`, suma ≈ 1). */
    colFr: number[];
    /** Fracción de alto de cada fila DENTRO de su columna (suma ≈ 1 por columna). */
    rowFr: number[][];
}

/** Distribuciones automáticas del mosaico. */
export type TileMode = "grid" | "columns" | "rows";

/** Altura reservada por la barra superior del escritorio (px). */
export const DESKTOP_TOP_INSET = 50;

/** Fracción mínima de una columna/fila del mosaico (evita divisores impracticables). */
const MIN_FR = 0.08;

export interface DesktopWallpaper {
    type: "inherit" | "custom";
    /** URL de imagen o cadena CSS de gradiente (solo 'custom'). */
    value?: string;
}

/** Criterios de ordenación automática de iconos. */
export type DesktopSortMode = "manual" | "name" | "type" | "date";
/** Densidad de la rejilla del escritorio (afecta separación de celdas). */
export type DesktopDensity = "cozy" | "compact" | "spacious";
/** Tema/tinte cristalino por escritorio (acento del lienzo). */
export type DesktopTheme = "auto" | "azure" | "emerald" | "amber" | "crimson" | "violet";

/**
 * Preferencias de diseño y vista POR escritorio. Todas opcionales para
 * retrocompatibilidad: un escritorio antiguo sin `view` usa los valores
 * por defecto (DEFAULT_DESKTOP_VIEW) y sigue funcionando igual.
 */
export interface DesktopView {
    /** Tamaño base de los iconos del escritorio. */
    iconSize?: DesktopIconSize;
    /** Muestra el patrón de rejilla del lienzo. */
    showGrid?: boolean;
    /** Densidad de la rejilla (separación entre celdas). */
    density?: DesktopDensity;
    /** Criterio de ordenación (manual conserva posiciones libres). */
    sortMode?: DesktopSortMode;
    /** Tema/tinte del escritorio. */
    theme?: DesktopTheme;
    /** Snap de VENTANAS a mitades/cuartos al arrastrar a los bordes (v1.2). */
    windowSnap?: boolean;
}

export const DEFAULT_DESKTOP_VIEW: Required<DesktopView> = {
    iconSize: "md",
    showGrid: false,
    density: "cozy",
    sortMode: "manual",
    theme: "auto",
    windowSnap: true,
};

export interface Desktop {
    id: string;
    name: string;
    wallpaper?: DesktopWallpaper;
    icons: DesktopIcon[];
    windows: DesktopWindow[];
    /** Preferencias de vista/diseño (opcional; ver DEFAULT_DESKTOP_VIEW). */
    view?: DesktopView;
    /** Mosaico activo (pantalla dividida). Ausente → ventanas libres (v1.3). */
    tiling?: DesktopTiling;
    /**
     * PÁGINAS del escritorio (v1.4 · Adenda 69 · H-3), estilo pantalla de inicio
     * de iOS/Android: varias pantallas de iconos, deslizables lateralmente.
     * Ausente → 1 página (retrocompatible: un escritorio guardado antes de esto
     * carga tal cual, con todos sus iconos en la única página que existe).
     * Las VENTANAS **no** se paginan: viven en su propia capa (ver §H-3).
     */
    pageCount?: number;
    /** Página visible (0-based). Ausente → 0. */
    activePage?: number;
}

/** Máximo de páginas por escritorio (defensivo). */
export const MAX_DESKTOP_PAGES = 12;

/** Página efectiva de un icono (retrocompatible: sin `page` ⇒ 0). */
export function iconPage(icon: DesktopIcon): number {
    return typeof icon.page === "number" && Number.isFinite(icon.page) && icon.page > 0
        ? Math.floor(icon.page)
        : 0;
}

// ── Tipo REAL de un elemento (y reparación de lo ya guardado) ────
// Regla StarSeed: toda mejora migra lo guardado. Los escritorios antiguos
// guardaron TODO como `kind: "app"`, así que cada elemento se pintaba como
// una app genérica sin su icono y sin sus opciones. Aquí se deduce el tipo
// por sus huellas, conservando el tipo cuando ya era correcto.
const TIPOS_ICONO: ReadonlySet<string> = new Set([
    "app", "file", "folder", "widget", "link", "ventana", "ajustes", "sugerencias",
]);

/** ¿El `refId` es un widget real del registro? */
function esWidgetDeRegistro(refId: string | undefined): boolean {
    return Boolean(refId && Object.prototype.hasOwnProperty.call(WIDGET_MANIFEST, refId));
}

/** Deduce el tipo real de un icono guardado (migración en la carga). */
export function tipoRealDeIcono(raw: {
    kind?: unknown;
    refId?: unknown;
    url?: unknown;
    fileKind?: unknown;
    text?: unknown;
    thumbUrl?: unknown;
    children?: unknown;
    ventana?: unknown;
}): DesktopIconKind {
    const guardado = typeof raw.kind === "string" && TIPOS_ICONO.has(raw.kind)
        ? raw.kind as DesktopIconKind
        : null;
    const refId = typeof raw.refId === "string" ? raw.refId : undefined;
    const url = typeof raw.url === "string" && raw.url.length > 0 ? raw.url : undefined;
    const fileKind = typeof raw.fileKind === "string" && raw.fileKind.length > 0 ? raw.fileKind : undefined;
    const tieneTexto = typeof raw.text === "string" && raw.text.length > 0;
    const tieneMiniatura = typeof raw.thumbUrl === "string" && raw.thumbUrl.length > 0;

    // ESC1205A: los tipos vivos se reconocen aunque una versión vieja los pasara a app.
    if (guardado === "ventana" || normalizarDestino(raw.ventana)) return "ventana";
    if (guardado === "ajustes" || refId === REF_AJUSTES) return "ajustes";
    if (guardado === "sugerencias" || refId === REF_SUGERENCIAS) return "sugerencias";
    // Folder: lo delata su contenido (aunque viniera como app).
    if (guardado === "folder" || Array.isArray(raw.children)) return "folder";
    // Widget: su refId existe en el registro de widgets del OS.
    if (guardado === "widget" || esWidgetDeRegistro(refId)) return "widget";
    // Archivo: huella de tipo de contenido, texto de nota o miniatura.
    if (guardado === "file" || fileKind || tieneTexto || tieneMiniatura) return "file";
    // Enlace: una URL suelta, sin `refId` de app (si tiene app, manda la app).
    if (guardado === "link" || (url && !refId)) return "link";
    // App real del catálogo (o lo ya guardado si era un tipo válido).
    if (guardado === "app" || refId) return "app";
    return guardado ?? "app";
}

/** Qué componente del escritorio pinta este elemento (contrato de forma). */
export type ComponenteElemento =
    | "app" | "widget" | "archivo" | "navegador" | "carpeta"
    | "ventana" | "ajustes" | "sugerencias";

export const COMPONENTE_POR_KIND: Record<DesktopIconKind, ComponenteElemento> = {
    app: "app",
    widget: "widget",
    file: "archivo",
    link: "navegador",
    folder: "carpeta",
    ventana: "ventana",
    ajustes: "ajustes",
    sugerencias: "sugerencias",
};

/** Componente real de un elemento según su tipo ya migrado. */
export function componenteDeIcono(icon: Pick<DesktopIcon, "kind">): ComponenteElemento {
    return COMPONENTE_POR_KIND[icon.kind] ?? "app";
}

/** Nº de páginas efectivo (retrocompatible: sin `pageCount` ⇒ 1). */
export function desktopPageCount(d: Desktop): number {
    const raw = typeof d.pageCount === "number" && Number.isFinite(d.pageCount) ? Math.floor(d.pageCount) : 1;
    return Math.min(MAX_DESKTOP_PAGES, Math.max(1, raw));
}

/** Página visible efectiva (clamp al rango real). */
export function desktopActivePage(d: Desktop): number {
    const n = desktopPageCount(d);
    const raw = typeof d.activePage === "number" && Number.isFinite(d.activePage) ? Math.floor(d.activePage) : 0;
    return Math.min(n - 1, Math.max(0, raw));
}

/** Iconos raíz de UNA página del escritorio. */
export function iconsOfPage(d: Desktop, page: number): DesktopIcon[] {
    return d.icons.filter((i) => iconPage(i) === page);
}

/**
 * «Convertir a…» (Filee) de un icono del escritorio.
 *
 * Solo un ARCHIVO con URL real se puede convertir: la conversión va por esa
 * referencia. Las notas sin URL, apps, widgets, folders y enlaces web devuelven
 * `null` y el menú no enseña el submenú. Se descartan los esquemas que el
 * navegador no puede leer (`javascript:`, `vbscript:`, `file:`). Puro: sin DOM,
 * sin red, sin disco. Contrato: `architecture/conversion-archivos.md`.
 */
export function archivoConvertibleDeIcono(
    icon: Pick<DesktopIcon, "kind" | "name" | "url"> | null | undefined,
): { nombre: string; url: string } | null {
    if (!icon || icon.kind !== "file") return null;
    const url = (icon.url ?? "").trim();
    if (!url || /^(?:javascript|vbscript|file):/i.test(url)) return null;
    return { nombre: (icon.name ?? "").trim() || "archivo", url };
}

export interface DesktopsState {
    desktops: Desktop[];
    activeId: string;
    /** Rejilla magnética de iconos (opcional, conmutable). */
    snap: boolean;
    savedAt: number;
}

// ── Constantes ───────────────────────────────────────────────────
const LS_KEY = "starseed.desktops.v1";
const DESKTOPS_EVENT = "starseed:desktops";
export const DESKTOPS_RESTORED_EVENT = "starseed:desktops:restored";

const PUSH_DEBOUNCE_MS = 1800;
const POLL_INTERVAL_MS = 30_000;

const EMPTY_STATE: DesktopsState = { desktops: [], activeId: "", snap: true, savedAt: 0 };

// ── Helpers de bajo nivel ────────────────────────────────────────
function isClient(): boolean {
    return typeof window !== "undefined" && typeof localStorage !== "undefined";
}

let _seq = 0;
export function newId(prefix: string): string {
    try {
        if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
            return `${prefix}-${crypto.randomUUID()}`;
        }
    } catch { /* noop */ }
    return `${prefix}-${Date.now().toString(36)}-${(_seq++).toString(36)}`;
}

function num(v: unknown, fallback: number): number {
    return typeof v === "number" && Number.isFinite(v) ? v : fallback;
}

function str(v: unknown, fallback: string): string {
    return typeof v === "string" && v.length > 0 ? v : fallback;
}

// ── Normalización defensiva (datos locales o restaurados de la nube) ──
/** Límite de profundidad de anidamiento (defensivo contra ciclos/datos corruptos). */
const MAX_FOLDER_DEPTH = 8;

function normalizeWidgetAppearance(raw: unknown): DesktopWidgetAppearance | undefined {
    if (!raw || typeof raw !== "object") return undefined;
    const r = raw as Record<string, unknown>;
    const out: DesktopWidgetAppearance = {};
    if (typeof r.opacity === "number" && Number.isFinite(r.opacity)) out.opacity = Math.min(1, Math.max(0.2, r.opacity));
    if (typeof r.tint === "string" && r.tint) out.tint = r.tint;
    if (typeof r.radius === "number" && Number.isFinite(r.radius)) out.radius = Math.min(32, Math.max(8, r.radius));
    return Object.keys(out).length > 0 ? out : undefined;
}

function normalizeWidgetSpan(raw: unknown): DesktopWidgetSpan | undefined {
    if (!raw || typeof raw !== "object") return undefined;
    const r = raw as Record<string, unknown>;
    const cols = num(r.cols, 0);
    const rows = num(r.rows, 0);
    if (cols < 1 || cols > 4 || rows < 1 || rows > 4) return undefined;
    return { cols: Math.round(cols) as 1 | 2 | 3 | 4, rows: Math.round(rows) as 1 | 2 | 3 | 4 };
}

function normalizeIcon(raw: unknown, depth = 0): DesktopIcon | null {
    if (!raw || typeof raw !== "object") return null;
    const r = raw as Record<string, unknown>;
    // Migración: repara el tipo aunque el escritorio viejo lo guardara como app.
    const kind = tipoRealDeIcono(r);
    const icon: DesktopIcon = {
        id: str(r.id, newId("icon")),
        kind,
        refId: typeof r.refId === "string" ? r.refId : undefined,
        url: typeof r.url === "string" ? r.url : undefined,
        name: str(r.name, "Sin nombre"),
        iconUrl: typeof r.iconUrl === "string" ? r.iconUrl : undefined,
        x: Math.min(0.98, Math.max(0, num(r.x, 0.05))),
        y: Math.min(0.98, Math.max(0, num(r.y, 0.05))),
        size: r.size === "sm" || r.size === "lg" ? r.size : "md",
        sizeExplicit: r.sizeExplicit === true ? true : undefined,
        viewMode: r.viewMode === "preview" ? "preview" : "icon",
        formato: normalizarFormato(r.formato),
        ventana: normalizarDestino(r.ventana),
        accent: typeof r.accent === "string" ? r.accent : undefined,
        fileKind: typeof r.fileKind === "string" ? r.fileKind : undefined,
        thumbUrl: typeof r.thumbUrl === "string" ? r.thumbUrl : undefined,
        text: typeof r.text === "string" ? r.text : undefined,
        createdAt: typeof r.createdAt === "number" && Number.isFinite(r.createdAt) ? r.createdAt : undefined,
        appearance: normalizeWidgetAppearance(r.appearance),
        widgetSpan: normalizeWidgetSpan(r.widgetSpan),
        // H-3: sin `page` ⇒ página 0 (los escritorios ya guardados cargan enteros
        // en su única pantalla). Se clampa arriba en normalizeDesktop contra el
        // pageCount real, para que un dato corrupto no esconda iconos.
        page: typeof r.page === "number" && Number.isFinite(r.page) && r.page > 0
            ? Math.min(MAX_DESKTOP_PAGES - 1, Math.floor(r.page))
            : undefined,
    };
    // Folders: ramificación jerárquica. Admite folders anidados (v1.1) pero
    // conserva intactos los datos antiguos (que solo tenían hijos no-folder).
    if (kind === "folder" && Array.isArray(r.children) && depth < MAX_FOLDER_DEPTH) {
        icon.children = r.children
            .map((c) => normalizeIcon(c, depth + 1))
            .filter((c): c is DesktopIcon => c !== null);
    } else if (kind === "folder") {
        icon.children = [];
    }
    return icon;
}

/**
 * Y mínima de una ventana. Adenda 68 · B-1 (CAUSA RAÍZ del bug del difuminado):
 * la barra superior del escritorio vive en z-[40] con `backdrop-blur-2xl`, y
 * TODA la capa de ventanas vive en z-[15] → cualquier ventana colocada dentro
 * de la banda 0..DESKTOP_TOP_INSET quedaba PINTADA DEBAJO de esa barra
 * translúcida y borrosa (se veía apagada, «en una capa inferior») y sus
 * botones cerrar/minimizar/maximizar ni siquiera recibían el clic. Se clampa
 * aquí (normalización) para REPARAR también los escritorios ya guardados así.
 */
function clampWindowY(y: number): number {
    return Math.max(DESKTOP_TOP_INSET, y);
}

function normalizeWindow(raw: unknown): DesktopWindow | null {
    if (!raw || typeof raw !== "object") return null;
    const r = raw as Record<string, unknown>;
    const cr = r.contentRef as Record<string, unknown> | undefined;
    const type = cr?.type;
    if (
        type !== "app" && type !== "file" && type !== "widget" && type !== "browser"
        && type !== "folder" && type !== "ajustes" && type !== "sugerencias"
    ) return null;
    return {
        id: str(r.id, newId("win")),
        contentRef: {
            type,
            ref: str(cr?.ref, ""),
            name: typeof cr?.name === "string" ? cr.name : undefined,
            meta: cr?.meta && typeof cr.meta === "object" ? (cr.meta as Record<string, string | undefined>) : undefined,
        },
        x: num(r.x, 64),
        y: clampWindowY(num(r.y, DESKTOP_TOP_INSET)),
        w: Math.max(280, num(r.w, 760)),
        h: Math.max(200, num(r.h, 520)),
        z: Math.max(1, num(r.z, 1)),
        minimized: r.minimized === true,
        maximized: r.maximized === true,
        fullscreen: r.fullscreen === true,
        prev: r.prev && typeof r.prev === "object"
            ? {
                x: num((r.prev as Record<string, unknown>).x, 64),
                y: clampWindowY(num((r.prev as Record<string, unknown>).y, DESKTOP_TOP_INSET)),
                w: Math.max(280, num((r.prev as Record<string, unknown>).w, 760)),
                h: Math.max(200, num((r.prev as Record<string, unknown>).h, 520)),
            }
            : undefined,
    };
}

/** Normaliza fracciones a suma 1 con un mínimo por celda (defensivo). */
function normalizeFractions(raw: unknown, n: number): number[] {
    if (n <= 0) return [];
    const arr = Array.isArray(raw) ? raw : [];
    const vals = Array.from({ length: n }, (_, i) => {
        const v = num(arr[i], 0);
        return v > 0 && Number.isFinite(v) ? v : 1 / n;
    });
    const total = vals.reduce((a, b) => a + b, 0) || 1;
    const scaled = vals.map((v) => Math.max(MIN_FR, v / total));
    const sum = scaled.reduce((a, b) => a + b, 0) || 1;
    return scaled.map((v) => v / sum);
}

/**
 * Mosaico: se normaliza SIEMPRE contra las ventanas realmente visibles del
 * escritorio, de modo que un doc antiguo (sin `tiling`), corrupto o con ids
 * fantasma nunca rompe el render — simplemente se cae a ventanas libres.
 */
function normalizeTiling(raw: unknown, windows: DesktopWindow[]): DesktopTiling | undefined {
    if (!raw || typeof raw !== "object") return undefined;
    const r = raw as Record<string, unknown>;
    if (!Array.isArray(r.cols)) return undefined;
    const live = new Set(windows.filter((w) => !w.minimized && !w.fullscreen).map((w) => w.id));
    const seen = new Set<string>();
    const cols: string[][] = [];
    for (const col of r.cols) {
        if (!Array.isArray(col)) continue;
        const rows = col.filter(
            (id): id is string => typeof id === "string" && live.has(id) && !seen.has(id) && (seen.add(id), true),
        );
        if (rows.length > 0) cols.push(rows);
    }
    if (cols.length === 0) return undefined;
    const rawRowFr = Array.isArray(r.rowFr) ? r.rowFr : [];
    return {
        cols,
        colFr: normalizeFractions(r.colFr, cols.length),
        rowFr: cols.map((col, i) => normalizeFractions(rawRowFr[i], col.length)),
    };
}

function normalizeView(raw: unknown): DesktopView | undefined {
    if (!raw || typeof raw !== "object") return undefined;
    const v = raw as Record<string, unknown>;
    const out: DesktopView = {};
    if (v.iconSize === "sm" || v.iconSize === "md" || v.iconSize === "lg") out.iconSize = v.iconSize;
    if (typeof v.showGrid === "boolean") out.showGrid = v.showGrid;
    if (v.density === "cozy" || v.density === "compact" || v.density === "spacious") out.density = v.density;
    if (v.sortMode === "manual" || v.sortMode === "name" || v.sortMode === "type" || v.sortMode === "date") out.sortMode = v.sortMode;
    if (
        v.theme === "auto" || v.theme === "azure" || v.theme === "emerald" ||
        v.theme === "amber" || v.theme === "crimson" || v.theme === "violet"
    ) out.theme = v.theme;
    if (typeof v.windowSnap === "boolean") out.windowSnap = v.windowSnap;
    return Object.keys(out).length > 0 ? out : undefined;
}

function normalizeDesktop(raw: unknown): Desktop | null {
    if (!raw || typeof raw !== "object") return null;
    const r = raw as Record<string, unknown>;
    const wp = r.wallpaper as Record<string, unknown> | undefined;
    const windows = Array.isArray(r.windows)
        ? r.windows.map((w) => normalizeWindow(w)).filter((w): w is DesktopWindow => w !== null)
        : [];
    const icons = Array.isArray(r.icons)
        ? r.icons.map((i) => normalizeIcon(i)).filter((i): i is DesktopIcon => i !== null)
        : [];
    // ── Páginas (H-3) ────────────────────────────────────────────────
    // El nº de páginas NUNCA puede dejar iconos huérfanos: si un dato viejo o
    // corrupto tiene un icono en la página 3 pero pageCount dice 1, se amplía
    // el pageCount (jamás se esconde un icono del usuario).
    const maxIconPage = icons.reduce((m, i) => Math.max(m, iconPage(i)), 0);
    const rawCount = typeof r.pageCount === "number" && Number.isFinite(r.pageCount) ? Math.floor(r.pageCount) : 1;
    const pageCount = Math.min(MAX_DESKTOP_PAGES, Math.max(1, rawCount, maxIconPage + 1));
    const rawActive = typeof r.activePage === "number" && Number.isFinite(r.activePage) ? Math.floor(r.activePage) : 0;
    const activePage = Math.min(pageCount - 1, Math.max(0, rawActive));
    return {
        id: str(r.id, newId("desk")),
        name: str(r.name, "Escritorio"),
        wallpaper: wp && (wp.type === "custom" || wp.type === "inherit")
            ? { type: wp.type, value: typeof wp.value === "string" ? wp.value : undefined }
            : undefined,
        icons,
        windows,
        view: normalizeView(r.view),
        tiling: normalizeTiling(r.tiling, windows),
        // Solo se persisten si NO son los valores por defecto ⇒ un escritorio de
        // una sola página se guarda exactamente igual que antes (sin campos nuevos).
        pageCount: pageCount > 1 ? pageCount : undefined,
        activePage: activePage > 0 ? activePage : undefined,
    };
}

export function normalizeState(raw: unknown): DesktopsState | null {
    if (!raw || typeof raw !== "object") return null;
    const r = raw as Record<string, unknown>;
    if (!Array.isArray(r.desktops)) return null;
    const desktops = r.desktops
        .map((d) => normalizeDesktop(d))
        .filter((d): d is Desktop => d !== null);
    const activeId =
        typeof r.activeId === "string" && desktops.some((d) => d.id === r.activeId)
            ? r.activeId
            : (desktops[0]?.id ?? "");
    return {
        desktops,
        activeId,
        snap: r.snap !== false,
        savedAt: num(r.savedAt, 0),
    };
}

// ── Snapshot cacheado (estabilidad referencial para React) ──────
let cache: { raw: string; value: DesktopsState } = { raw: "", value: EMPTY_STATE };

function readRaw(): string {
    if (!isClient()) return "";
    try {
        return localStorage.getItem(LS_KEY) ?? "";
    } catch {
        return "";
    }
}

export function readDesktopsSnapshot(): DesktopsState {
    const raw = readRaw();
    if (raw === cache.raw) return cache.value;
    let value: DesktopsState = EMPTY_STATE;
    if (raw) {
        try {
            value = normalizeState(JSON.parse(raw)) ?? EMPTY_STATE;
        } catch {
            value = EMPTY_STATE;
        }
    }
    cache = { raw, value };
    return value;
}

function emitChange(): void {
    if (!isClient()) return;
    try {
        window.dispatchEvent(new Event(DESKTOPS_EVENT));
    } catch { /* noop */ }
}

/**
 * (2026-09-26) La instantánea escrita se deja en caché ANTES de avisar: antes, cada cambio
 * (abrir, cerrar, enfocar, mover) se serializaba, se volvía a leer y a parsear entero, y
 * `normalizeState` devolvía objetos NUEVOS para todo → el lienzo y el contenido de TODAS
 * las ventanas se repintaban en cada cambio. Ahora los escritorios y ventanas que no cambian
 * conservan su referencia y React (memo) no los toca.
 */
function write(state: DesktopsState, savedAt: number = Date.now()): void {
    if (!isClient()) return;
    const next: DesktopsState = { ...state, savedAt };
    try {
        const raw = JSON.stringify(next);
        localStorage.setItem(LS_KEY, raw);
        cache = { raw, value: next };
    } catch {
        /* cuota / modo privado: degradamos en silencio */
    }
    emitChange();
}

function mutate(fn: (s: DesktopsState) => DesktopsState): void {
    write(fn(readDesktopsSnapshot()));
}

function mutateDesktop(desktopId: string, fn: (d: Desktop) => Desktop): void {
    mutate((s) => ({
        ...s,
        desktops: s.desktops.map((d) => (d.id === desktopId ? fn(d) : d)),
    }));
}

// ── Posicionamiento: hueco libre en rejilla virtual (fracciones) ──
const GRID = { x0: 0.015, y0: 0.03, dx: 0.121, dy: 0.19, cols: 8, rows: 5 };

/**
 * Hueco libre de UNA página (H-3): dos iconos de páginas distintas pueden
 * ocupar la misma casilla — no se ven a la vez. Sin `page` se usa la página
 * activa del escritorio (0 en los escritorios de siempre).
 */
export function findFreeSpot(desktop: Desktop, page?: number): { x: number; y: number } {
    const p = page ?? desktopActivePage(desktop);
    const peers = iconsOfPage(desktop, p);
    const taken = (fx: number, fy: number) =>
        peers.some((i) => Math.abs(i.x - fx) < 0.06 && Math.abs(i.y - fy) < 0.095);
    for (let r = 0; r < GRID.rows; r++) {
        for (let c = 0; c < GRID.cols; c++) {
            const fx = GRID.x0 + c * GRID.dx;
            const fy = GRID.y0 + r * GRID.dy;
            if (!taken(fx, fy)) return { x: fx, y: fy };
        }
    }
    const n = peers.length;
    return {
        x: Math.min(0.9, GRID.x0 + (n % GRID.cols) * GRID.dx * 0.5),
        y: Math.min(0.85, GRID.y0 + (Math.floor(n / GRID.cols) % GRID.rows) * GRID.dy * 0.5 + 0.04),
    };
}

// ── Helpers de árbol de iconos (ramificación jerárquica) ─────────
/** Recorre el árbol de iconos aplicando `fn` a cada nodo (incluye hijos). */
function mapIconTree(icons: DesktopIcon[], fn: (i: DesktopIcon) => DesktopIcon): DesktopIcon[] {
    return icons.map((i) => {
        const mapped = fn(i);
        if (mapped.kind === "folder" && mapped.children && mapped.children.length > 0) {
            return { ...mapped, children: mapIconTree(mapped.children, fn) };
        }
        return mapped;
    });
}

/** Elimina el nodo `id` en cualquier nivel del árbol. */
function removeFromTree(icons: DesktopIcon[], id: string): DesktopIcon[] {
    return icons
        .filter((i) => i.id !== id)
        .map((i) =>
            i.kind === "folder" && i.children
                ? { ...i, children: removeFromTree(i.children, id) }
                : i,
        );
}

/** Busca un icono por id en cualquier nivel. */
export function findIconInTree(icons: DesktopIcon[], id: string): DesktopIcon | null {
    for (const i of icons) {
        if (i.id === id) return i;
        if (i.kind === "folder" && i.children) {
            const hit = findIconInTree(i.children, id);
            if (hit) return hit;
        }
    }
    return null;
}

/** ¿`ancestorId` contiene (directa o indirectamente) a `nodeId`? Evita ciclos. */
function isDescendant(icons: DesktopIcon[], ancestorId: string, nodeId: string): boolean {
    const anc = findIconInTree(icons, ancestorId);
    if (!anc || anc.kind !== "folder" || !anc.children) return false;
    return findIconInTree(anc.children, nodeId) !== null;
}

/** Inserta `node` como hijo del folder `folderId` (en cualquier nivel). */
function insertIntoFolder(icons: DesktopIcon[], folderId: string, node: DesktopIcon): DesktopIcon[] {
    return icons.map((i) => {
        if (i.id === folderId && i.kind === "folder") {
            return { ...i, children: [...(i.children ?? []), node] };
        }
        if (i.kind === "folder" && i.children) {
            return { ...i, children: insertIntoFolder(i.children, folderId, node) };
        }
        return i;
    });
}

// ── Acciones: escritorios ────────────────────────────────────────
function makeDesktop(name: string): Desktop {
    return { id: newId("desk"), name, icons: [], windows: [] };
}

/** Siembra el primer escritorio si no hay ninguno (solo cliente). */
export function seedIfEmpty(): void {
    if (!isClient()) return;
    const s = readDesktopsSnapshot();
    if (s.desktops.length > 0) return;
    const first = makeDesktop("Escritorio 1");
    write({ desktops: [first], activeId: first.id, snap: true, savedAt: Date.now() });
}

export function createDesktop(name?: string): string {
    const d = makeDesktop(name?.trim() || `Escritorio ${readDesktopsSnapshot().desktops.length + 1}`);
    mutate((s) => ({ ...s, desktops: [...s.desktops, d], activeId: d.id }));
    return d.id;
}

export function renameDesktop(id: string, name: string): void {
    const clean = name.trim();
    if (!clean) return;
    mutate((s) => ({
        ...s,
        desktops: s.desktops.map((d) => (d.id === id ? { ...d, name: clean } : d)),
    }));
}

export function deleteDesktop(id: string): void {
    mutate((s) => {
        if (s.desktops.length <= 1) return s; // siempre queda al menos uno
        const desktops = s.desktops.filter((d) => d.id !== id);
        return {
            ...s,
            desktops,
            activeId: s.activeId === id ? (desktops[0]?.id ?? "") : s.activeId,
        };
    });
}

export function setActiveDesktop(id: string): void {
    mutate((s) => (s.desktops.some((d) => d.id === id) ? { ...s, activeId: id } : s));
}

export function setWallpaper(desktopId: string, wallpaper: DesktopWallpaper | undefined): void {
    mutateDesktop(desktopId, (d) => ({ ...d, wallpaper }));
}

export function setSnap(snap: boolean): void {
    mutate((s) => ({ ...s, snap }));
}

/** Duplica un escritorio completo (iconos con nuevas identidades, sin ventanas). */
export function duplicateDesktop(id: string): string | null {
    const src = readDesktopsSnapshot().desktops.find((d) => d.id === id);
    if (!src) return null;
    const newDeskId = newId("desk");
    const cloneTree = (node: DesktopIcon): DesktopIcon => ({
        ...node,
        id: newId("icon"),
        children: node.children?.map(cloneTree),
    });
    const clone: Desktop = {
        id: newDeskId,
        name: `${src.name} (copia)`,
        wallpaper: src.wallpaper ? { ...src.wallpaper } : undefined,
        view: src.view ? { ...src.view } : undefined,
        icons: src.icons.map(cloneTree),
        windows: [],
    };
    mutate((s) => {
        const idx = s.desktops.findIndex((d) => d.id === id);
        const desktops = [...s.desktops];
        desktops.splice(idx + 1, 0, clone);
        return { ...s, desktops, activeId: newDeskId };
    });
    return newDeskId;
}

/** Reordena un escritorio de `fromIndex` a `toIndex` (drag de pestañas/lista). */
export function reorderDesktops(fromIndex: number, toIndex: number): void {
    mutate((s) => {
        if (
            fromIndex < 0 || toIndex < 0 ||
            fromIndex >= s.desktops.length || toIndex >= s.desktops.length ||
            fromIndex === toIndex
        ) return s;
        const desktops = [...s.desktops];
        const [moved] = desktops.splice(fromIndex, 1);
        desktops.splice(toIndex, 0, moved);
        return { ...s, desktops };
    });
}

/** Fija (mezcla) las preferencias de vista/diseño de un escritorio. */
export function setDesktopView(desktopId: string, patch: Partial<DesktopView>): void {
    mutateDesktop(desktopId, (d) => ({ ...d, view: { ...(d.view ?? {}), ...patch } }));
}

/**
 * Tamaño para TODO el escritorio: deja `view.iconSize` como valor por
 * defecto de lo nuevo y aplica el tamaño a cada icono ya presente (también
 * dentro de folders). El ajuste individual posterior sigue mandando.
 */
export function setDesktopIconSize(desktopId: string, size: DesktopIconSize): void {
    mutateDesktop(desktopId, (d) => ({
        ...d,
        view: { ...(d.view ?? {}), iconSize: size },
        // El ajuste global vuelve a mandar: se limpia la marca individual.
        icons: mapIconTree(d.icons, (i) => ({ ...i, size, sizeExplicit: undefined })),
    }));
}

// ── Acciones: iconos ─────────────────────────────────────────────
export interface NewIconInput {
    kind: DesktopIconKind;
    name: string;
    refId?: string;
    url?: string;
    iconUrl?: string;
    accent?: string;
    fileKind?: string;
    thumbUrl?: string;
    text?: string;
    size?: DesktopIconSize;
    viewMode?: DesktopIconViewMode;
    formato?: DesktopFormato;
    ventana?: DesktopVentanaDestino;
    x?: number;
    y?: number;
    /** Página destino (H-3). Ausente → la página ACTIVA del escritorio. */
    page?: number;
}

/** Construye un DesktopIcon a partir de un input (posición ya resuelta). */
function buildIcon(input: NewIconInput, id: string, spot: { x: number; y: number }, page: number): DesktopIcon {
    // Un input con huellas de otro tipo (URL, widget, hijos…) se corrige aquí:
    // nada entra al escritorio con el tipo equivocado.
    const kind = tipoRealDeIcono({
        kind: input.kind, refId: input.refId, url: input.url,
        fileKind: input.fileKind, text: input.text, thumbUrl: input.thumbUrl,
        children: input.kind === "folder" ? [] : undefined,
        ventana: input.ventana,
    });
    // Ajustes y sugerencias llevan referencia estable (recuperable tras un cliente viejo).
    const refId = kind === "ajustes" ? REF_AJUSTES : kind === "sugerencias" ? REF_SUGERENCIAS : input.refId;
    return {
        id,
        kind,
        refId,
        url: input.url,
        formato: input.formato,
        ventana: input.ventana,
        name: input.name,
        iconUrl: input.iconUrl,
        accent: input.accent,
        fileKind: input.fileKind,
        thumbUrl: input.thumbUrl,
        text: input.text,
        createdAt: Date.now(),
        x: spot.x,
        y: spot.y,
        size: input.size ?? "md",
        viewMode: input.viewMode ?? "icon",
        ...(page > 0 ? { page } : {}),
        ...(input.kind === "folder" ? { children: [] } : {}),
    };
}

/**
 * Añade un icono al escritorio (o DENTRO de un folder, en cualquier nivel).
 * Desde v1.1 se admiten folders dentro de folders (ramificación). Devuelve su id.
 */
export function addIcon(desktopId: string, input: NewIconInput, folderId?: string): string {
    const id = newId("icon");
    mutateDesktop(desktopId, (d) => {
        // Los iconos nuevos nacen en la página que el usuario está VIENDO (H-3).
        const page = Math.min(
            desktopPageCount(d) - 1,
            Math.max(0, input.page ?? desktopActivePage(d)),
        );
        const spot = input.x !== undefined && input.y !== undefined
            ? { x: input.x, y: input.y }
            : findFreeSpot(d, page);
        // Hereda el tamaño que el escritorio tenga elegido para lo nuevo.
        const icon = buildIcon(
            { ...input, size: input.size ?? d.view?.iconSize },
            id, spot, page,
        );
        if (folderId && findIconInTree(d.icons, folderId)?.kind === "folder") {
            // Dentro de un folder la página no aplica (el folder ya vive en una).
            return { ...d, icons: insertIntoFolder(d.icons, folderId, { ...icon, page: undefined }) };
        }
        return { ...d, icons: [...d.icons, icon] };
    });
    return id;
}

export function updateIcon(desktopId: string, iconId: string, patch: Partial<DesktopIcon>): void {
    mutateDesktop(desktopId, (d) => ({
        ...d,
        icons: mapIconTree(d.icons, (i) =>
            i.id === iconId
                // Un tamaño elegido a mano para ESTE icono queda marcado y manda
                // sobre el ajuste global; el resto de cambios no toca la marca.
                ? { ...i, ...patch, id: i.id, kind: i.kind, ...(patch.size ? { sizeExplicit: true } : {}) }
                : i,
        ),
    }));
}

/** Fija (mezcla) la apariencia personalizada de un widget (icono con preview). */
export function setWidgetAppearance(desktopId: string, iconId: string, patch: Partial<DesktopWidgetAppearance>): void {
    mutateDesktop(desktopId, (d) => ({
        ...d,
        icons: mapIconTree(d.icons, (i) =>
            i.id === iconId ? { ...i, appearance: { ...(i.appearance ?? {}), ...patch } } : i,
        ),
    }));
}

/** Restablece la apariencia de un widget al cristal por defecto del sistema. */
export function resetWidgetAppearance(desktopId: string, iconId: string): void {
    mutateDesktop(desktopId, (d) => ({
        ...d,
        icons: mapIconTree(d.icons, (i) => (i.id === iconId ? { ...i, appearance: undefined } : i)),
    }));
}

/** Fija la huella en celdas (1x1..4x4) de un widget con vista previa viva. */
export function setWidgetSpan(desktopId: string, iconId: string, span: DesktopWidgetSpan): void {
    mutateDesktop(desktopId, (d) => ({
        ...d,
        icons: mapIconTree(d.icons, (i) => (i.id === iconId ? { ...i, widgetSpan: span } : i)),
    }));
}

export function moveIcon(desktopId: string, iconId: string, x: number, y: number): void {
    updateIcon(desktopId, iconId, {
        x: Math.min(0.98, Math.max(0, x)),
        y: Math.min(0.98, Math.max(0, y)),
    });
}

export function removeIcon(desktopId: string, iconId: string): void {
    mutateDesktop(desktopId, (d) => {
        // Recolecta ids de la subrama borrada (para cerrar ventanas de folder huérfanas).
        const target = findIconInTree(d.icons, iconId);
        const orphanIds = new Set<string>([iconId]);
        const collect = (node: DesktopIcon) => {
            if (node.kind === "folder" && node.children) {
                node.children.forEach((c) => { orphanIds.add(c.id); collect(c); });
            }
        };
        if (target) collect(target);
        return {
            ...d,
            icons: removeFromTree(d.icons, iconId),
            windows: d.windows.filter(
                (w) => !(w.contentRef.type === "folder" && orphanIds.has(w.contentRef.ref)),
            ),
        };
    });
}

/**
 * Mueve un icono existente DENTRO de un folder (o al raíz si folderId es null).
 * Evita ciclos (no permite meter un folder dentro de sí mismo o de su
 * descendencia). Retrocompatible y aditivo.
 */
export function moveIconToFolder(desktopId: string, iconId: string, folderId: string | null): void {
    mutateDesktop(desktopId, (d) => {
        if (folderId === iconId) return d;
        const node = findIconInTree(d.icons, iconId);
        if (!node) return d;
        // Destino folder explícito pero inválido (no es folder) → no-op.
        if (folderId !== null && findIconInTree(d.icons, folderId)?.kind !== "folder") return d;
        // No mover un folder a su propia descendencia.
        if (node.kind === "folder" && folderId && isDescendant(d.icons, iconId, folderId)) return d;
        const stripped = removeFromTree(d.icons, iconId);
        if (folderId) {
            return { ...d, icons: insertIntoFolder(stripped, folderId, { ...node, page: undefined }) };
        }
        // Al raíz (folderId === null): sale a la página VISIBLE, en un hueco libre.
        const page = desktopActivePage(d);
        const spot = findFreeSpot({ ...d, icons: stripped }, page);
        return {
            ...d,
            icons: [...stripped, { ...node, x: spot.x, y: spot.y, page: page > 0 ? page : undefined }],
        };
    });
}

/** Duplica un icono (misma referencia; nueva identidad y posición). */
export function duplicateIcon(desktopId: string, iconId: string): string | null {
    const src = findIconInTree(readDesktopsSnapshot().desktops.find((d) => d.id === desktopId)?.icons ?? [], iconId);
    if (!src) return null;
    const newIconId = newId("icon");
    const cloneTree = (node: DesktopIcon): DesktopIcon => ({
        ...node,
        id: node.id === src.id ? newIconId : newId("icon"),
        createdAt: Date.now(),
        children: node.children?.map(cloneTree),
    });
    mutateDesktop(desktopId, (d) => {
        // La copia nace en la página que se está viendo (no en la del original,
        // que puede estar en otra pantalla y "desaparecer" a ojos del usuario).
        const page = desktopActivePage(d);
        const spot = findFreeSpot(d, page);
        const clone: DesktopIcon = {
            ...cloneTree(src),
            x: spot.x,
            y: spot.y,
            name: `${src.name} (copia)`,
            page: page > 0 ? page : undefined,
        };
        return { ...d, icons: [...d.icons, clone] };
    });
    return newIconId;
}

/** Re-identifica un nodo y toda su descendencia (identidad nueva, misma referencia). */
export function reidentifyIcon(node: DesktopIcon): DesktopIcon {
    return {
        ...node,
        id: newId("icon"),
        createdAt: Date.now(),
        children: node.children?.map(reidentifyIcon),
    };
}

/**
 * Inserta un NODO ya construido en el escritorio (motor de PEGAR del
 * portapapeles, H-2). Siempre re-identifica: el Lienzo Universal dice que se
 * REFERENCIA la entidad (refId/url intactos), nunca se duplica la entidad —
 * pero la identidad del icono sí es nueva. Devuelve el id del icono pegado.
 */
export function insertIconNode(
    desktopId: string,
    node: DesktopIcon,
    folderId?: string | null,
    spot?: { x: number; y: number },
): string {
    const fresh = reidentifyIcon(node);
    mutateDesktop(desktopId, (d) => {
        if (folderId && findIconInTree(d.icons, folderId)?.kind === "folder") {
            return { ...d, icons: insertIntoFolder(d.icons, folderId, { ...fresh, page: undefined }) };
        }
        const page = desktopActivePage(d);
        const at = spot ?? findFreeSpot(d, page);
        return {
            ...d,
            icons: [...d.icons, {
                ...fresh,
                x: Math.min(0.98, Math.max(0, at.x)),
                y: Math.min(0.98, Math.max(0, at.y)),
                page: page > 0 ? page : undefined,
            }],
        };
    });
    return fresh.id;
}

// ── Acciones: PÁGINAS del escritorio (H-3) ───────────────────────
/** Cambia la página visible (clamp defensivo). */
export function setDesktopPage(desktopId: string, page: number): void {
    mutateDesktop(desktopId, (d) => {
        const n = desktopPageCount(d);
        const p = Math.min(n - 1, Math.max(0, Math.floor(page)));
        if (p === desktopActivePage(d)) return d;
        return { ...d, activePage: p > 0 ? p : undefined };
    });
}

/** Añade una página al final y salta a ella. Devuelve su índice (o el actual). */
export function addDesktopPage(desktopId: string): number {
    let result = 0;
    mutateDesktop(desktopId, (d) => {
        const n = desktopPageCount(d);
        if (n >= MAX_DESKTOP_PAGES) { result = desktopActivePage(d); return d; }
        result = n;
        return { ...d, pageCount: n + 1, activePage: n };
    });
    return result;
}

/**
 * Elimina una página. Sus iconos NO se borran: se recolocan en la página
 * anterior (nunca se pierde nada del usuario). No se puede quedar sin páginas.
 */
export function removeDesktopPage(desktopId: string, page: number): void {
    mutateDesktop(desktopId, (d) => {
        const n = desktopPageCount(d);
        if (n <= 1) return d;
        const p = Math.min(n - 1, Math.max(0, Math.floor(page)));
        const target = Math.max(0, p - 1);
        // Reasigna: la página borrada cae a `target`; las de la derecha bajan una.
        const relocated = d.icons.map((i) => {
            const ip = iconPage(i);
            const np = ip === p ? target : ip > p ? ip - 1 : ip;
            return { ...i, page: np > 0 ? np : undefined };
        });
        // Recoloca en rejilla los que ATERRIZAN en la página destino, para que no
        // queden apilados encima de los que ya estaban ahí.
        const landing = relocated.filter((i) => iconPage(i) === target);
        const laidOut = layoutInGrid(landing);
        const byId = new Map(laidOut.map((i) => [i.id, i]));
        const count = n - 1;
        const active = Math.min(count - 1, Math.max(0, target));
        return {
            ...d,
            icons: relocated.map((i) => byId.get(i.id) ?? i),
            pageCount: count > 1 ? count : undefined,
            activePage: active > 0 ? active : undefined,
        };
    });
}

/** Mueve un icono raíz a otra página (y le busca hueco allí). */
export function moveIconToPage(desktopId: string, iconId: string, page: number): void {
    mutateDesktop(desktopId, (d) => {
        const n = desktopPageCount(d);
        const p = Math.min(n - 1, Math.max(0, Math.floor(page)));
        const node = d.icons.find((i) => i.id === iconId);
        if (!node || iconPage(node) === p) return d;
        const spot = findFreeSpot(d, p);
        return {
            ...d,
            icons: d.icons.map((i) =>
                i.id === iconId ? { ...i, page: p > 0 ? p : undefined, x: spot.x, y: spot.y } : i,
            ),
        };
    });
}

// ── Organización de iconos (opciones tipo computadora) ───────────
/** Peso de tipo para ordenar (folders primero, luego apps, widgets…). */
function kindRank(k: DesktopIconKind): number {
    switch (k) {
        case "folder": return 0;
        case "app": return 1;
        case "widget": return 2;
        case "link": return 3;
        case "file": return 4;
        case "ventana": return 5;
        case "ajustes": return 6;
        case "sugerencias": return 7;
        default: return 8;
    }
}

function iconComparator(mode: DesktopSortMode): (a: DesktopIcon, b: DesktopIcon) => number {
    if (mode === "name") return (a, b) => a.name.localeCompare(b.name, "es", { sensitivity: "base" });
    if (mode === "type") return (a, b) => kindRank(a.kind) - kindRank(b.kind) || a.name.localeCompare(b.name, "es");
    if (mode === "date") return (a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0) || a.name.localeCompare(b.name, "es");
    // manual: conserva el orden espacial (arriba-izquierda → abajo-derecha)
    return (a, b) => a.y - b.y || a.x - b.x;
}

/** Recoloca los iconos raíz en la rejilla virtual siguiendo el orden dado. */
function layoutInGrid(icons: DesktopIcon[]): DesktopIcon[] {
    return icons.map((icon, n) => {
        const c = n % GRID.cols;
        const r = Math.floor(n / GRID.cols);
        return { ...icon, x: GRID.x0 + c * GRID.dx, y: GRID.y0 + r * GRID.dy };
    });
}

/**
 * Ordena los iconos raíz por el criterio dado y los recoloca en rejilla.
 * Guarda el criterio en la vista del escritorio (persistente).
 */
/**
 * Ordena/recoloca PÁGINA A PÁGINA (H-3): cada pantalla tiene su propia rejilla,
 * así que ordenar no puede mezclar iconos de páginas distintas ni apilarlos.
 * En un escritorio de una sola página el resultado es idéntico al de siempre.
 */
function relayoutByPage(d: Desktop, order: (a: DesktopIcon, b: DesktopIcon) => number): DesktopIcon[] {
    const pages = desktopPageCount(d);
    const out: DesktopIcon[] = [];
    for (let p = 0; p < pages; p++) {
        const sorted = iconsOfPage(d, p).sort(order);
        out.push(...layoutInGrid(sorted));
    }
    return out;
}

export function sortIcons(desktopId: string, mode: DesktopSortMode): void {
    mutateDesktop(desktopId, (d) => ({
        ...d,
        icons: relayoutByPage(d, iconComparator(mode)),
        view: { ...(d.view ?? {}), sortMode: mode },
    }));
}

/** Auto-organiza los iconos raíz en rejilla conservando su orden espacial. */
export function autoArrangeIcons(desktopId: string): void {
    mutateDesktop(desktopId, (d) => ({
        ...d,
        icons: relayoutByPage(d, (a, b) => a.y - b.y || a.x - b.x),
    }));
}

/** Crea una nota rápida como icono-archivo con texto embebido. */
export function createNoteIcon(desktopId: string, name = "Nota", text = "", folderId?: string): string {
    return addIcon(
        desktopId,
        { kind: "file", name, fileKind: "note", text, accent: "#FBBF24", viewMode: "icon" },
        folderId,
    );
}

// ── Acciones: ventanas ───────────────────────────────────────────
function nextZ(d: Desktop): number {
    return d.windows.reduce((m, w) => Math.max(m, w.z), 0) + 1;
}

/** Renormaliza z cuando crece demasiado (evita números infinitos). */
function rebaseZ(windows: DesktopWindow[]): DesktopWindow[] {
    const sorted = [...windows].sort((a, b) => a.z - b.z);
    return windows.map((w) => ({ ...w, z: sorted.indexOf(w) + 1 }));
}

export interface OpenWindowOptions {
    w?: number;
    h?: number;
    /** Si true, NO reutiliza una ventana existente con el mismo contenido. */
    allowDuplicate?: boolean;
}

/** Abre una ventana (o enfoca la existente con el mismo contenido). Devuelve su id. */
export function openWindow(
    desktopId: string,
    contentRef: DesktopWindowContentRef,
    opts?: OpenWindowOptions,
): string {
    let resultId = newId("win");
    let etiqueta = "Ventana";
    switch (contentRef.type) {
        case "app":
            etiqueta = contentRef.name || "App";
            break;
        case "widget":
            etiqueta = contentRef.name || "Widget";
            break;
        case "browser":
            etiqueta = contentRef.name || "Navegador";
            break;
        case "file":
            etiqueta = contentRef.name || "Archivo";
            break;
        case "folder":
            etiqueta = contentRef.name || "Carpeta";
            break;
        case "ajustes":
            etiqueta = "Ajustes";
            break;
        case "sugerencias":
            etiqueta = "Sugerencias";
            break;
    }
    mutateDesktop(desktopId, (d) => {
        const dedupe = !opts?.allowDuplicate && contentRef.type !== "browser";
        const existing = dedupe
            ? d.windows.find((w) => w.contentRef.type === contentRef.type && w.contentRef.ref === contentRef.ref)
            : undefined;
        if (existing) {
            resultId = existing.id;
            const z = nextZ(d);
            return {
                ...d,
                windows: d.windows.map((w) =>
                    w.id === existing.id ? { ...w, minimized: false, z } : w,
                ),
            };
        }
        const vw = isClient() ? window.innerWidth : 1280;
        const vh = isClient() ? window.innerHeight : 800;
        // Ancho y alto base (respetando opciones y límites de viewport)
        const w = Math.min(opts?.w ?? 760, Math.max(300, vw - 48));
        const h = Math.min(opts?.h ?? 520, Math.max(220, vh - 150));
        // Geometría centrada usando la composición por aparato (sin posición guardada)
        const geo = geometriaVentana({ ancho: vw, alto: vh }, { tipo: "ventana", ancho: w, alto: h });
        const win: DesktopWindow = {
            id: resultId,
            contentRef,
            x: geo.x,
            y: geo.y,
            w: geo.ancho,
            h: geo.alto,
            z: nextZ(d),
            minimized: false,
            maximized: false,
        };
        // Si hay mosaico activo, la ventana nueva entra en él (no se queda suelta).
        return reconcileTiling({ ...d, windows: [...d.windows, win] });
    });
    if (typeof window !== "undefined") {
        emitirAccionVentana({ tipo: "ventana", etiqueta, datos: { ventanaId: resultId, accion: "abrir" } });
    }
    return resultId;
}

export function closeWindow(desktopId: string, winId: string): void {
    let etiqueta = "Ventana";
    mutateDesktop(desktopId, (d) => {
        const win = d.windows.find((w) => w.id === winId);
        if (win) {
            switch (win.contentRef.type) {
                case "app":
                    etiqueta = win.contentRef.name || "App";
                    break;
                case "widget":
                    etiqueta = win.contentRef.name || "Widget";
                    break;
                case "browser":
                    etiqueta = win.contentRef.name || "Navegador";
                    break;
                case "file":
                    etiqueta = win.contentRef.name || "Archivo";
                    break;
                case "folder":
                    etiqueta = win.contentRef.name || "Carpeta";
                    break;
                case "ajustes":
                    etiqueta = "Ajustes";
                    break;
                case "sugerencias":
                    etiqueta = "Sugerencias";
                    break;
            }
        }
        return reconcileTiling({ ...d, windows: d.windows.filter((w) => w.id !== winId) });
    });
    if (typeof window !== "undefined") {
        emitirAccionVentana({ tipo: "ventana", etiqueta, datos: { ventanaId: winId, accion: "cerrar" } });
    }
}

export function focusWindow(desktopId: string, winId: string): void {
    mutateDesktop(desktopId, (d) => {
        const target = d.windows.find((w) => w.id === winId);
        if (!target) return d;
        const top = d.windows.reduce((m, w) => Math.max(m, w.z), 0);
        if (target.z === top && !target.minimized) return d;
        let windows = d.windows.map((w) => (w.id === winId ? { ...w, z: top + 1 } : w));
        if (top + 1 > 500) windows = rebaseZ(windows);
        return { ...d, windows };
    });
}

export function setWindowMinimized(desktopId: string, winId: string, minimized: boolean): void {
    mutateDesktop(desktopId, (d) => {
        const z = minimized ? 0 : nextZ(d);
        return reconcileTiling({
            ...d,
            windows: d.windows.map((w) =>
                w.id === winId
                    ? { ...w, minimized, ...(minimized ? { fullscreen: false } : { z }) }
                    : w,
            ),
        });
    });
}

/**
 * Pantalla COMPLETA (B-3). A diferencia de `maximized` (que respeta la barra
 * superior y vive en la capa z-[15] del lienzo), la ventana en pantalla
 * completa se renderiza en su PROPIA capa por encima de la barra y del dock.
 * Guarda/restaura el rect previo igual que maximizar.
 */
export function toggleWindowFullscreen(desktopId: string, winId: string): void {
    mutateDesktop(desktopId, (d) => {
        const target = d.windows.find((w) => w.id === winId);
        if (!target) return d;
        const top = nextZ(d);
        const windows = d.windows.map((w) => {
            if (w.id !== winId) return w;
            if (w.fullscreen) {
                const prev = w.prev;
                return {
                    ...w,
                    fullscreen: false,
                    prev: undefined,
                    ...(prev ? { x: prev.x, y: clampWindowY(prev.y), w: prev.w, h: prev.h } : {}),
                };
            }
            return {
                ...w,
                fullscreen: true,
                minimized: false,
                z: top,
                prev: w.prev ?? { x: w.x, y: w.y, w: w.w, h: w.h },
            };
        });
        // Una ventana a pantalla completa sale del mosaico mientras dure.
        return reconcileTiling({ ...d, windows });
    });
}

export function toggleWindowMaximized(desktopId: string, winId: string): void {
    mutateDesktop(desktopId, (d) => ({
        ...d,
        windows: d.windows.map((w) => {
            if (w.id !== winId) return w;
            if (w.maximized) {
                const prev = w.prev;
                return {
                    ...w,
                    maximized: false,
                    prev: undefined,
                    ...(prev ? { x: prev.x, y: clampWindowY(prev.y), w: prev.w, h: prev.h } : {}),
                };
            }
            return {
                ...w,
                maximized: true,
                prev: { x: w.x, y: w.y, w: w.w, h: w.h },
            };
        }),
    }));
}

export function setWindowRect(desktopId: string, winId: string, rect: Partial<DesktopWindowRect>): void {
    mutateDesktop(desktopId, (d) => ({
        ...d,
        windows: d.windows.map((w) =>
            w.id === winId
                ? {
                    ...w,
                    ...(rect.x !== undefined ? { x: rect.x } : {}),
                    // B-1: ninguna ventana puede quedar bajo la barra superior.
                    ...(rect.y !== undefined ? { y: clampWindowY(rect.y) } : {}),
                    ...(rect.w !== undefined ? { w: Math.max(280, rect.w) } : {}),
                    ...(rect.h !== undefined ? { h: Math.max(200, rect.h) } : {}),
                }
                : w,
        ),
    }));
}

// ── Acciones: mosaico / pantalla dividida (B-3) ──────────────────

/** Ventanas que participan en el mosaico (visibles y no en pantalla completa). */
function tileableWindows(d: Desktop): DesktopWindow[] {
    return d.windows.filter((w) => !w.minimized && !w.fullscreen);
}

/**
 * Mantiene el mosaico coherente con las ventanas vivas: añade las nuevas a la
 * columna más corta, elimina las que ya no están y renormaliza fracciones.
 * Si no queda ninguna (o no había mosaico), devuelve el escritorio sin `tiling`.
 */
function reconcileTiling(d: Desktop): Desktop {
    if (!d.tiling) return d;
    const live = tileableWindows(d);
    const liveIds = new Set(live.map((w) => w.id));
    const placed = new Set<string>();
    const cols: string[][] = [];
    const rowFrIn: number[][] = [];
    d.tiling.cols.forEach((col, i) => {
        const rows: string[] = [];
        const frs: number[] = [];
        col.forEach((id, j) => {
            if (!liveIds.has(id) || placed.has(id)) return;
            placed.add(id);
            rows.push(id);
            frs.push(d.tiling!.rowFr[i]?.[j] ?? 0);
        });
        if (rows.length > 0) {
            cols.push(rows);
            rowFrIn.push(frs);
        }
    });
    // Ventanas nuevas → a la columna con menos filas (reparto natural).
    for (const w of live) {
        if (placed.has(w.id)) continue;
        if (cols.length === 0) { cols.push([w.id]); rowFrIn.push([0]); continue; }
        let best = 0;
        for (let i = 1; i < cols.length; i++) if (cols[i].length < cols[best].length) best = i;
        cols[best].push(w.id);
        rowFrIn[best].push(0);
    }
    if (cols.length === 0) {
        const { tiling: _drop, ...rest } = d;
        void _drop;
        return rest;
    }
    // Las columnas conservan su ancho; las filas nuevas entran a partes iguales.
    const colFr = normalizeFractions(
        cols.map((_, i) => d.tiling!.colFr[i] ?? 0),
        cols.length,
    );
    return {
        ...d,
        tiling: { cols, colFr, rowFr: cols.map((col, i) => normalizeFractions(rowFrIn[i], col.length)) },
    };
}

/** Construye un mosaico automático con TODAS las ventanas visibles. */
export function tileWindows(desktopId: string, mode: TileMode = "grid"): void {
    mutateDesktop(desktopId, (d) => {
        const live = tileableWindows(d).sort((a, b) => a.z - b.z);
        if (live.length === 0) return d;
        const n = live.length;
        const colCount =
            mode === "columns" ? n
                : mode === "rows" ? 1
                    : Math.ceil(Math.sqrt(n)); // grid ≈ cuadrado
        const cols: string[][] = Array.from({ length: colCount }, () => []);
        // Reparto por columnas (round-robin) → alturas equilibradas con cualquier N.
        live.forEach((w, i) => cols[i % colCount].push(w.id));
        const used = cols.filter((c) => c.length > 0);
        return {
            ...d,
            tiling: {
                cols: used,
                colFr: normalizeFractions([], used.length),
                rowFr: used.map((c) => normalizeFractions([], c.length)),
            },
        };
    });
}

/** Deshace el mosaico: las ventanas vuelven a ser libres (conservan su rect). */
export function clearTiling(desktopId: string): void {
    mutateDesktop(desktopId, (d) => {
        if (!d.tiling) return d;
        const { tiling: _drop, ...rest } = d;
        void _drop;
        return rest;
    });
}

/** Aplica el arrastre de un divisor: nuevas fracciones de columnas y/o filas. */
export function setTileFractions(
    desktopId: string,
    patch: { colFr?: number[]; rowFr?: { col: number; fr: number[] } },
): void {
    mutateDesktop(desktopId, (d) => {
        if (!d.tiling) return d;
        const t = d.tiling;
        const colFr = patch.colFr ? normalizeFractions(patch.colFr, t.cols.length) : t.colFr;
        const rowFr = patch.rowFr
            ? t.rowFr.map((fr, i) =>
                i === patch.rowFr!.col ? normalizeFractions(patch.rowFr!.fr, t.cols[i].length) : fr,
            )
            : t.rowFr;
        return { ...d, tiling: { ...t, colFr, rowFr } };
    });
}

/**
 * Rects en píxeles de cada ventana del mosaico para un viewport dado.
 * Puro (sin DOM) → el lienzo lo usa en render y el frame solo pinta.
 */
export function tiledRects(
    tiling: DesktopTiling,
    vw: number,
    vh: number,
    topInset: number,
    gap = 6,
): Record<string, DesktopWindowRect> {
    const out: Record<string, DesktopWindowRect> = {};
    const x0 = gap;
    const y0 = topInset + gap;
    const totalW = Math.max(0, vw - gap * 2);
    const totalH = Math.max(0, vh - y0 - gap);
    let cx = x0;
    tiling.cols.forEach((col, i) => {
        const cw = Math.round(totalW * (tiling.colFr[i] ?? 1 / tiling.cols.length));
        let cy = y0;
        col.forEach((id, j) => {
            const rh = Math.round(totalH * (tiling.rowFr[i]?.[j] ?? 1 / col.length));
            out[id] = {
                x: cx,
                y: cy,
                w: Math.max(120, cw - gap),
                h: Math.max(100, rh - gap),
            };
            cy += rh;
        });
        cx += cw;
    });
    return out;
}

// ── Suscripción + hooks ──────────────────────────────────────────
function subscribe(callback: () => void): () => void {
    if (!isClient()) return () => { };
    const onChange = () => callback();
    const onStorage = (e: StorageEvent) => {
        if (e.key === LS_KEY || e.key === null) callback();
    };
    window.addEventListener(DESKTOPS_EVENT, onChange);
    window.addEventListener("storage", onStorage);
    return () => {
        window.removeEventListener(DESKTOPS_EVENT, onChange);
        window.removeEventListener("storage", onStorage);
    };
}

const getServerSnapshot = (): DesktopsState => EMPTY_STATE;

/** Estado completo de los escritorios (SSR-safe). */
export function useDesktopsState(): DesktopsState {
    return useSyncExternalStore(subscribe, readDesktopsSnapshot, getServerSnapshot);
}

/** Escritorio activo (o null durante SSR/arranque). */
export function useActiveDesktop(): Desktop | null {
    const s = useDesktopsState();
    return s.desktops.find((d) => d.id === s.activeId) ?? s.desktops[0] ?? null;
}

// ════════════════════════════════════════════════════════════════
// Espejo soberano en la cuenta — imita src/lib/dashboards-sync.ts
// (prefs.desktops · merge no destructivo · restaura SOLO si vacío)
// ════════════════════════════════════════════════════════════════

interface DesktopsBackup {
    desktops: unknown;
    activeId?: unknown;
    snap?: unknown;
    savedAt: number;
}

function hasLocalDesktops(): boolean {
    return readDesktopsSnapshot().desktops.length > 0;
}

function collectLocalBackup(): DesktopsBackup | null {
    const s = readDesktopsSnapshot();
    if (s.desktops.length === 0) return null;
    return { desktops: s.desktops, activeId: s.activeId, snap: s.snap, savedAt: Date.now() };
}

function isBackup(x: unknown): x is DesktopsBackup {
    return (
        typeof x === "object" && x !== null &&
        "desktops" in x && Array.isArray((x as DesktopsBackup).desktops)
    );
}

function restoreBackupToLocal(backup: DesktopsBackup): void {
    if (!isClient()) return;
    const normalized = normalizeState({
        desktops: backup.desktops,
        activeId: backup.activeId,
        snap: backup.snap,
        savedAt: backup.savedAt,
    });
    if (!normalized || normalized.desktops.length === 0) return;
    // Conserva la fecha del respaldo: sellarlo como «ahora» lo hacía pasar por el más nuevo
    // y pisaba en las demás neuronas escritorios editados después (2026-09-26).
    write(normalized, backup.savedAt || 0);
    try {
        window.dispatchEvent(new Event(DESKTOPS_RESTORED_EVENT));
    } catch { /* noop */ }
}

/**
 * (2026-09-26, MEDIDO) Con la SESIÓN local, no con `auth.getUser()`: ese hacía una petición
 * a `/auth/v1/user` en cada cambio del escritorio y cada 30 s — ~790 por hora con una sola
 * pestaña abierta, tráfico de Supabase para saber algo que el navegador ya tiene.
 */
async function getUserId(): Promise<string | null> {
    try {
        const supabase = createClient();
        const { data } = await supabase.auth.getSession();
        return data?.session?.user?.id ?? null;
    } catch {
        return null;
    }
}

/** Huella del CONTENIDO del respaldo (sin `savedAt`): si no cambió, no se sube nada. */
let ultimoRespaldoSubido = "";
export function huellaRespaldo(b: { desktops: unknown; activeId?: unknown; snap?: unknown }): string {
    try {
        return JSON.stringify([b.desktops, b.activeId ?? null, b.snap ?? null]);
    } catch {
        return "";
    }
}

async function fetchRemoteBackup(userId: string): Promise<DesktopsBackup | null> {
    try {
        const supabase = createClient();
        const { data, error } = await supabase
            .from("user_settings")
            .select("prefs")
            .eq("user_id", userId)
            .maybeSingle();
        if (error || !data?.prefs || typeof data.prefs !== "object") return null;
        const prefs = data.prefs as Record<string, unknown>;
        return isBackup(prefs.desktops) ? (prefs.desktops as DesktopsBackup) : null;
    } catch {
        return null;
    }
}

/**
 * (2026-09-26) Respaldo SOLO si el contenido cambió, y como PARCHE atómico
 * (`merge_user_prefs`). Antes: cada 30 s leía la fila entera de preferencias, la reescribía
 * entera con `savedAt: ahora` (pisando lo que otros módulos hubieran escrito entre medias) y
 * cada escritura llegaba por tiempo real a todas las neuronas, que volvían a procesar todas
 * las preferencias: un tirón periódico y datos gastados sin motivo.
 */
async function pushBackup(userId: string): Promise<void> {
    try {
        const backup = collectLocalBackup();
        if (!backup) return;
        const huella = huellaRespaldo(backup);
        if (!huella || huella === ultimoRespaldoSubido) return;
        const readState = readDesktopsSnapshot();
        const res = await mergeUserPrefs({ desktops: { ...backup, savedAt: readState.savedAt || backup.savedAt } }, { userId });
        if (res.ok) ultimoRespaldoSubido = huella;
    } catch {
        /* best-effort: nunca rompemos el escritorio por la nube */
    }
}

/**
 * useDesktopsBackup — móntalo UNA vez en la página /escritorios.
 *  - Con sesión y SIN escritorios locales pero CON respaldo → restaura
 *    (sin reload: el store emite y la UI se refresca sola).
 *  - Con escritorios locales → respaldo con debounce ante cambios,
 *    intervalo suave y cambios de sesión. Defensivo y SSR-safe.
 */
export function useDesktopsBackup(): void {
    useEffect(() => {
        if (!isClient()) return;

        let active = true;
        let pushTimer: ReturnType<typeof setTimeout> | null = null;
        let supabase: ReturnType<typeof createClient> | null = null;
        try {
            supabase = createClient();
        } catch {
            supabase = null;
        }

        const schedulePush = () => {
            if (pushTimer) clearTimeout(pushTimer);
            pushTimer = setTimeout(() => {
                void (async () => {
                    const userId = await getUserId();
                    if (!active || !userId) return;
                    if (!hasLocalDesktops()) return;
                    await pushBackup(userId);
                })();
            }, PUSH_DEBOUNCE_MS);
        };

        const bootstrap = async (userId: string) => {
            if (!active) return;
            if (!hasLocalDesktops()) {
                const remote = await fetchRemoteBackup(userId);
                if (active && remote) {
                    restoreBackupToLocal(remote);
                    return;
                }
            }
            if (active && hasLocalDesktops()) await pushBackup(userId);
        };

        void (async () => {
            const userId = await getUserId();
            if (!active || !userId) return;
            await bootstrap(userId);
        })();

        // Cambios locales (mismo tab) + otras pestañas → respaldo debounced.
        const onLocalChange = () => schedulePush();
        const onStorage = (e: StorageEvent) => {
            if (e.key === LS_KEY || e.key === null) schedulePush();
        };
        window.addEventListener(DESKTOPS_EVENT, onLocalChange);
        window.addEventListener("storage", onStorage);

        const poll = setInterval(() => schedulePush(), POLL_INTERVAL_MS);

        const sub = supabase
            ? supabase.auth.onAuthStateChange((_event, session) => {
                void (async () => {
                    if (!active) return;
                    const userId = session?.user?.id ?? null;
                    if (userId) await bootstrap(userId);
                })();
            })
            : null;

        return () => {
            active = false;
            if (pushTimer) clearTimeout(pushTimer);
            clearInterval(poll);
            window.removeEventListener(DESKTOPS_EVENT, onLocalChange);
            window.removeEventListener("storage", onStorage);
            try {
                sub?.data.subscription.unsubscribe();
            } catch { /* noop */ }
        };
    }, []);
}
