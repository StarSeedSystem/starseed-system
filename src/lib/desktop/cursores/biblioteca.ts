/**
 * Cursores en la Biblioteca y en la Librería pública (CUR1221C). Mismas vías que los iconos
 * del dock (lib/dock/iconos/biblioteca.ts):
 *   · Guardar   → `saveItem` en la Biblioteca de la persona (archivo JSON `starseed.cursor`,
 *                 etiqueta `starseed-cursores`).
 *   · Compartir → `PublishDialog` con la categoría «Cursores y clics» (`cursores`).
 *   · Instalar  → se leen los guardados y los públicos; todo pasa por `leerPaquete`.
 */
import { listLibrary, readLibrarySnapshot, saveItem, type SavedItem } from "@/lib/library/entity-library";
import { listPublicItems, type PublicItem } from "@/lib/library/public-catalog";
import type { EntityRef } from "@/lib/sync/entity-state";
import {
    ETIQUETA_BIBLIOTECA, EXTENSION_PAQUETE, MAX_CARACTERES_CURSOR, MIME_PAQUETE, leerPaquete, paqueteATexto,
    type LecturaPaquete, type OrigenCursor, type PaqueteCursor,
} from "./propios";

export const CATEGORIA_LIBRERIA = "cursores" as const;

export interface ElementoCursor {
    id: string;
    origen: "biblioteca" | "libreria";
    nombre: string;
    lectura: Exclude<LecturaPaquete, { ok: false }>;
    fecha?: string;
}

export interface ListaCursores {
    elementos: ElementoCursor[];
    descartados: number;
    soloLocal?: boolean;
}

export const tituloDe = (nombre: string): string => `${nombre.replace(/[\\/:*?"<>|]+/g, " ").trim() || "cursor"}${EXTENSION_PAQUETE}`;

function refIdUnico(): string {
    const azar = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID().slice(0, 8) : Math.random().toString(36).slice(2, 10);
    return `cursor-${Date.now().toString(36)}-${azar}`;
}

export type GuardadoCursor = { ok: true; item: SavedItem } | { ok: false; error: string };

/** Guarda un paquete (cursor o preajuste) en la Biblioteca. Devuelve el item listo para publicar. */
export async function guardarCursorEnBiblioteca(ref: EntityRef, paquete: PaqueteCursor): Promise<GuardadoCursor> {
    const content = paqueteATexto(paquete);
    if (content.length > MAX_CARACTERES_CURSOR) return { ok: false, error: "Es demasiado grande para guardarlo." };
    const tags = [ETIQUETA_BIBLIOTECA, "cursor", paquete.cursor ? "imagen" : "starseed"];
    const title = tituloDe(paquete.nombre);
    try {
        const res = await saveItem(
            ref,
            { type: "file", refId: refIdUnico(), title, mime: MIME_PAQUETE, language: "json", content, tags, description: "Cursor de StarSeed" },
            null,
        );
        if (!res.ok) return { ok: false, error: "No se pudo guardar en tu Biblioteca." };
        return {
            ok: true,
            item: { id: res.id, type: "file", title, tags, folderId: null, addedAt: new Date().toISOString(), addedBy: "", mime: MIME_PAQUETE, language: "json", content },
        };
    } catch (e) {
        return { ok: false, error: e instanceof Error ? e.message : "No se pudo guardar en tu Biblioteca." };
    }
}

function elemento(id: string, origen: "biblioteca" | "libreria", contenido: unknown, fecha?: string): ElementoCursor | null {
    if (typeof contenido !== "string" || contenido.length > MAX_CARACTERES_CURSOR * 1.2) return null;
    const lectura = leerPaquete(contenido, origen as OrigenCursor);
    if (!lectura.ok) return null;
    return { id, origen, nombre: lectura.nombre, lectura, fecha };
}

/** Lo guardado en la Biblioteca con la etiqueta de cursores (nube; si no responde, la copia local). */
export async function listarCursoresGuardados(ref: EntityRef): Promise<ListaCursores> {
    let soloLocal = false;
    let doc;
    try { doc = await listLibrary(ref); } catch { soloLocal = true; doc = readLibrarySnapshot(ref); }
    const elementos: ElementoCursor[] = [];
    let descartados = 0;
    for (const it of doc.items.filter((i) => i.tags?.includes(ETIQUETA_BIBLIOTECA))) {
        const e = elemento(it.id, "biblioteca", it.content, it.addedAt);
        if (e) elementos.push(e); else descartados++;
    }
    return { elementos, descartados, ...(soloLocal ? { soloLocal } : {}) };
}

/** Lo público de la Librería en «Cursores y clics». */
export async function listarCursoresPublicos(): Promise<ListaCursores> {
    const filas: PublicItem[] = await listPublicItems({ category: CATEGORIA_LIBRERIA });
    const elementos: ElementoCursor[] = [];
    let descartados = 0;
    for (const f of filas) {
        const e = elemento(f.id, "libreria", f.payload?.content, f.createdAt);
        if (e) elementos.push(e); else descartados++;
    }
    return { elementos, descartados };
}
