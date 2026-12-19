"use client";

/**
 * ═════════════════════════════════════════════════════════════════════════
 * StarSeed OS — Biblioteca · RESEÑAS POR VERSION
 * ---------------------------------------------------------------------------
 * Reseñas individuales por versión de paquete, con media por versión
 * y total. Compatible con ratings.ts (la estrella local pasa a ser tu
 * reseña de la versión instalada, migración sin pérdida).
 *
 * Persistencia (localStorage, soberana; SSR-safe y defensiva):
 *   · `starseed.library.resenas.v1` → { [paqueteId]: { [version]: { resena, estrellas, autor, fecha, editada? } } }
 *   Las claves viajan con la cuenta (SYNCED_KEYS en settings-sync.ts).
 *
 * Lo público se publica por el canal de comentarios de entidad
 * (`item-comments.ts`) con un prefijo de tipo para distinguirlo.
 * ═════════════════════════════════════════════════════════════════════════
 */

import { RATINGS_KEY, USAGE_KEY, isClient } from "./ratings";

/** Tipo de reseña individual por versión. */
export interface Resena {
    /** ID del paquete. */
    paqueteId: string;
    /** Versión del paquete. */
    version: string;
    /** 1–5 estrellas. */
    estrellas: number;
    /** Texto de la reseña. */
    texto: string;
    /** Autor (ID de usuario). */
    autor: string;
    /** Fecha ISO. */
    fecha: string;
    /** ¿Ha sido editada? */
    editada?: boolean;
}

/** Mapa de reseñas por paquete y versión. */
interface ResenasMap {
    [paqueteId: string]: Record<string, Resena>;
}

/** Clave de persistencia local. */
const RESENAS_KEY = "starseed.library.resenas.v1";

/** Lee el mapa completo de reseñas (defensivo). */
function readResenasMap(mapOverride?: Record<string, Record<string, Resena>>): ResenasMap {
    if (typeof window !== "undefined" && window.localStorage && !mapOverride) {
        try {
            const raw = window.localStorage.getItem(RESENAS_KEY);
            if (!raw) return {};
            const parsed = JSON.parse(raw);
            if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
            return parsed as ResenasMap;
        } catch {
            return {};
        }
    }
    // Fallback: usar el mapa proporcionado para pruebas
    if (mapOverride) return mapOverride as ResenasMap;
    return {};
}

/** Escribe el mapa de reseñas. */
function writeResenasMap(map: ResenasMap): void {
    if (!isClient()) return;
    try {
        window.localStorage.setItem(RESENAS_KEY, JSON.stringify(map));
    } catch {
        /* cuota / modo privado: degradamos en silencio */
    }
}

/* ═══════════════ Valoraciones por versión ═══════════════ */

/** Media de estrellas para una versión específica de un paquete. */
export function mediaPorVersion(paqueteId: string, version: string, mapOverride?: Record<string, Record<string, Resena>>): number {
    const map = readResenasMap(mapOverride);
    const paquete = map[paqueteId];
    if (!paquete) return 0;
    const entries = Object.values(paquete).filter(
        (r) => r.version === version && typeof r.estrellas === "number"
    );
    if (entries.length === 0) return 0;
    const sum = entries.reduce((acc, r) => acc + r.estrellas, 0);
    return Math.round((sum / entries.length) * 100) / 100;
}

/** Media total de todas las estrellas de todas las reseñas. */
export function mediaTotal(mapOverride?: Record<string, Record<string, Resena>>): number {
    const map = readResenasMap(mapOverride);
    const all: number[] = [];
    for (const paquete of Object.values(map)) {
        for (const r of Object.values(paquete)) {
            if (typeof r.estrellas === "number") all.push(r.estrellas);
        }
    }
    if (all.length === 0) return 0;
    const sum = all.reduce((acc, val) => acc + val, 0);
    return Math.round((sum / all.length) * 100) / 100;
}

/** Todas las reseñas de un paquete, opcionalmente filtrado por versión. */
export function resenasDe(paqueteId: string, version?: string, mapOverride?: Record<string, Record<string, Resena>>): Resena[] {
    const map = readResenasMap(mapOverride);
    const paquete = map[paqueteId];
    if (!paquete) return [];
    if (version) {
        return Object.values(paquete).filter((r) => r.version === version);
    }
    return Object.values(paquete);
}

/** Tu propia reseña para un paquete y versión, o `undefined` si no la has dado. */
export function miResena(paqueteId: string, version?: string, mapOverride?: Record<string, Record<string, Resena>>): Resena | undefined {
    const map = readResenasMap(mapOverride);
    const paquete = map[paqueteId];
    if (!paquete) return undefined;
    if (version) {
        return paquete[version];
    }
    // Devuelve la reseña más reciente (por fecha) sin versión específica
    const entries = Object.values(paquete).filter(
        (r) => !version || r.version === version
    );
    if (entries.length === 0) return undefined;
    return entries.sort((a, b) => new Date(b.fecha).getTime() - new Date(a.fecha).getTime())[0];
}

/** Guarda/actualiza tu reseña de un paquete en una versión específica. */
export function setResena(
    paqueteId: string,
    version: string,
    estrellas: number,
    texto: string,
    autor: string,
    mapOverride?: Record<string, Record<string, Resena>>
): void {
    if (!isClient() || !paqueteId) return;
    const clamped = Math.max(1, Math.min(5, Math.round(estrellas)));
    const map = readResenasMap(mapOverride);
    if (!map[paqueteId]) map[paqueteId] = {};
    map[paqueteId][version] = {
        paqueteId,
        version,
        estrellas: clamped,
        texto,
        autor,
        fecha: new Date().toISOString(),
        editada: false,
    };
    writeResenasMap(map);
    emitResenasEvent();
}

/** Marca una reseña como editada. */
export function marcarEditada(paqueteId: string, version: string, mapOverride?: Record<string, Record<string, Resena>>): void {
    if (!isClient() || !paqueteId) return;
    const map = readResenasMap(mapOverride);
    const paquete = map[paqueteId];
    if (!paquete || !(version in paquete)) return;
    paquete[version].editada = true;
    writeResenasMap(map);
    emitResenasEvent();
}

/** Elimina tu reseña de un paquete y versión. */
export function clearResena(paqueteId: string, version: string, mapOverride?: Record<string, Record<string, Resena>>): void {
    if (!isClient() || !paqueteId) return;
    const map = readResenasMap(mapOverride);
    const paquete = map[paqueteId];
    if (!paquete) return;
    delete paquete[version];
    if (Object.keys(paquete).length === 0) delete map[paqueteId];
    writeResenasMap(map);
    emitResenasEvent();
}

/* ═══════════════ Eventos ═══════════════ */

function emitResenasEvent(): void {
    if (!isClient()) return;
    try {
        window.dispatchEvent(new Event("starseed:resenas"));
    } catch {
        /* noop */
    }
}