"use client";

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * StarSeed OS — Biblioteca · VALORACIÓN LOCAL (estrellas) + CONTADOR DE USO
 * ---------------------------------------------------------------------------
 * Complemento honesto a la ficha rica de la Biblioteca (App Store / Play
 * Store): cada persona puede valorar 1–5 estrellas cualquier paquete
 * instalable, y el sistema lleva la cuenta de cuántas veces se ha ABIERTO
 * (acción real: "Abrir" en la ficha/tarjeta) desde que se instaló.
 *
 * HONESTIDAD RADICAL:
 *   · La valoración es SOLO local (tu opinión, en tu dispositivo/cuenta). No
 *     hay agregación social real todavía — no fingimos una media de "miles de
 *     usuarios"; mostramos exactamente lo que hay: tu propia estrella.
 *   · El contador de uso cuenta aperturas reales (abrir/instalar), nunca un
 *     número inventado.
 *
 * Persistencia (localStorage, soberana; SSR-safe y defensiva):
 *   · `starseed.library.ratings.v1` → { [packageId]: { stars, ratedAt } }
 *   · `starseed.library.usage.v1`   → { [packageId]: { count, lastUsedAt } }
 * Ambas claves viajan con la cuenta (SYNCED_KEYS en settings-sync.ts) para que
 * tu valoración y tu uso sigan a la misma cuenta soberana en cualquier
 * dispositivo (Identidad Soberana · metagenesis.md §6).
 *
 * Emite el mismo evento `starseed:library` que el resto del motor de paquetes
 * para que toda la Biblioteca reaccione con un único listener.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import type { Resena } from "./resenas";

export const RATINGS_KEY = "starseed.library.ratings.v1";
export const USAGE_KEY = "starseed.library.usage.v1";
/** Clave del registro de instalados (misma que packages.ts). */
const INSTALLED_KEY = "starseed.library.installed.v1";
/** Autor de la reseña que vive en este dispositivo/cuenta. */
export const AUTOR_LOCAL = "local";
/** Mismo evento que packages.ts (LIBRARY_EVENT): un único canal para la UI. */
const LIBRARY_EVENT = "starseed:library";

export interface RatingEntry {
  /** 1–5 estrellas. */
  stars: number;
  /** Marca de tiempo de la última valoración. */
  ratedAt: number;
  /** Versión instalada a la que pertenece la estrella (reseña por versión). */
  version?: string;
  /** Texto libre de la reseña (opcional). */
  texto?: string;
  /** Autor de la reseña local. */
  autor?: string;
  /** ¿Se editó después de crearla? */
  editada?: boolean;
}

export interface UsageEntry {
  /** Nº de veces que se ha abierto/usado el paquete. */
  count: number;
  /** Marca de tiempo del último uso. */
  lastUsedAt: number;
}

function isClient(): boolean {
  return typeof window !== "undefined" && typeof window.localStorage !== "undefined";
}

function readJson<T>(key: string): T | null {
  if (!isClient()) return null;
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function writeJson(key: string, value: unknown): void {
  if (!isClient()) return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* cuota / modo privado: degradamos en silencio */
  }
}

function emitLibraryEvent(): void {
  if (!isClient()) return;
  try {
    window.dispatchEvent(new Event(LIBRARY_EVENT));
  } catch {
    /* noop */
  }
}

/* ═══════════════════════════ Valoraciones ═══════════════════════════ */

/** Versión instalada de un paquete, leída del registro de instalados. */
function versionInstalada(id: string): string | undefined {
  const raw = readJson<unknown>(INSTALLED_KEY);
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const entry = (raw as Record<string, unknown>)[id];
  if (!entry || typeof entry !== "object") return undefined;
  const version = (entry as Record<string, unknown>).version;
  return typeof version === "string" && version.trim() ? version.trim() : undefined;
}

function readRatingsMap(): Record<string, RatingEntry> {
  const raw = readJson<unknown>(RATINGS_KEY);
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out: Record<string, RatingEntry> = {};
  let migrado = false;
  for (const [id, entry] of Object.entries(raw as Record<string, unknown>)) {
    if (!entry || typeof entry !== "object") continue;
    const e = entry as Record<string, unknown>;
    const stars = typeof e.stars === "number" ? Math.round(e.stars) : 0;
    if (stars < 1 || stars > 5) continue;
    const guardada = typeof e.version === "string" && e.version.trim() ? e.version.trim() : undefined;
    const version = guardada ?? versionInstalada(id);
    if (version && version !== guardada) migrado = true;
    out[id] = {
      stars,
      ratedAt: typeof e.ratedAt === "number" ? e.ratedAt : Date.now(),
      version,
      texto: typeof e.texto === "string" ? e.texto : undefined,
      autor: typeof e.autor === "string" && e.autor.trim() ? e.autor : AUTOR_LOCAL,
      editada: typeof e.editada === "boolean" ? e.editada : undefined,
    };
    if (out[id].autor === AUTOR_LOCAL && e.autor !== AUTOR_LOCAL) migrado = true;
  }
  // Migración sin pérdida: la estrella local antigua pasa a ser la reseña de
  // la versión instalada, conservando estrellas y fecha originales.
  if (migrado && isClient()) writeJson(RATINGS_KEY, out);
  return out;
}

/**
 * Tus reseñas locales por versión (una por paquete: la de la versión instalada).
 * Alimenta las funciones puras de `resenas.ts` (`mediaPorVersion`, `resenasDe`…).
 */
export function getResenas(): Resena[] {
  return Object.entries(readRatingsMap())
    .filter(([, entry]) => !!entry.version)
    .map(([paqueteId, entry]) => ({
      paqueteId,
      version: entry.version as string,
      estrellas: entry.stars,
      texto: entry.texto ?? "",
      autor: entry.autor ?? AUTOR_LOCAL,
      fecha: entry.ratedAt,
      editada: entry.editada,
    }));
}

/** Mapa completo de valoraciones (defensivo). */
export function getRatingsMap(): Record<string, RatingEntry> {
  return readRatingsMap();
}

/** Tu valoración (1–5) de un paquete, o `undefined` si aún no lo valoraste. */
export function getRating(id: string): number | undefined {
  return readRatingsMap()[id]?.stars;
}

/**
 * Guarda/actualiza tu valoración (1–5 estrellas) de un paquete. Si el paquete
 * está instalado, la estrella queda como tu reseña de esa versión (y admite
 * texto); si no, sigue funcionando como valoración local del paquete.
 */
export function setRating(id: string, stars: number, texto?: string): void {
  if (!isClient() || !id) return;
  const clamped = Math.max(1, Math.min(5, Math.round(stars)));
  const map = readRatingsMap();
  const prev = map[id];
  const version = versionInstalada(id) ?? prev?.version;
  map[id] = {
    stars: clamped,
    ratedAt: Date.now(),
    version,
    texto: texto !== undefined ? texto.trim() : prev?.texto,
    autor: prev?.autor ?? AUTOR_LOCAL,
    editada: prev ? true : undefined,
  };
  writeJson(RATINGS_KEY, map);
  emitLibraryEvent();
}

/** Quita tu valoración de un paquete (vuelve a "sin valorar"). */
export function clearRating(id: string): void {
  if (!isClient() || !id) return;
  const map = readRatingsMap();
  if (!(id in map)) return;
  delete map[id];
  writeJson(RATINGS_KEY, map);
  emitLibraryEvent();
}

/* ═══════════════════════════ Contador de uso ═══════════════════════════ */

function readUsageMap(): Record<string, UsageEntry> {
  const raw = readJson<unknown>(USAGE_KEY);
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out: Record<string, UsageEntry> = {};
  for (const [id, entry] of Object.entries(raw as Record<string, unknown>)) {
    if (!entry || typeof entry !== "object") continue;
    const e = entry as Record<string, unknown>;
    out[id] = {
      count: typeof e.count === "number" && e.count >= 0 ? e.count : 0,
      lastUsedAt: typeof e.lastUsedAt === "number" ? e.lastUsedAt : Date.now(),
    };
  }
  return out;
}

/** Mapa completo de uso (defensivo). */
export function getUsageMap(): Record<string, UsageEntry> {
  return readUsageMap();
}

/** Nº de veces que se ha abierto/usado un paquete (0 si nunca). */
export function getUsageCount(id: string): number {
  return readUsageMap()[id]?.count ?? 0;
}

/** Marca de tiempo del último uso, o `undefined` si nunca se usó. */
export function getLastUsedAt(id: string): number | undefined {
  return readUsageMap()[id]?.lastUsedAt;
}

/** Registra una apertura/uso real del paquete (incrementa el contador). */
export function recordUsage(id: string): void {
  if (!isClient() || !id) return;
  const map = readUsageMap();
  const prev = map[id];
  map[id] = { count: (prev?.count ?? 0) + 1, lastUsedAt: Date.now() };
  writeJson(USAGE_KEY, map);
  emitLibraryEvent();
}

/** Ids ordenados por uso descendente (para "Usados recientemente/más"). */
export function mostUsedIds(limit = 8): string[] {
  const map = readUsageMap();
  return Object.entries(map)
    .sort((a, b) => b[1].count - a[1].count || b[1].lastUsedAt - a[1].lastUsedAt)
    .slice(0, limit)
    .map(([id]) => id);
}
