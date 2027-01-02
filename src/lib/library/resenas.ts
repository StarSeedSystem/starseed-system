"use client";

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * StarSeed OS — Biblioteca · RESEÑAS POR VERSIÓN (puro, sin React)
 * ---------------------------------------------------------------------------
 * Reseñas locales por versión de paquete: {paqueteId, version, estrellas 1–5,
 * texto, autor, fecha}. Media por versión y total. Compatible con ratings.ts
 * (la estrella local pasa a ser tu reseña de la versión instalada). Lo público
 * vive en `resenas-nube.ts`; esto queda para las reseñas antiguas de este navegador.
 *
 * Persistencia (localStorage, soberana; SSR-safe y defensiva):
 *   · `starseed.library.resenas.v1` → { [paqueteId]: { [version]: Resena[] } }
 * Emite evento `starseed:library` para que la UI reaccione.
 * ═══════════════════════════════════════════════════════════════════════════
 */

export const RESENAS_KEY = "starseed.library.resenas.v1";
const LIBRARY_EVENT = "starseed:library";

export interface Resena {
  /** 1–5 estrellas. */
  estrellas: number;
  /** Texto de la reseña (opcional). */
  texto: string;
  /** Id del autor (cuenta). */
  autorId: string;
  /** Etiqueta legible del autor. */
  autorLabel?: string;
  /** Marca de tiempo ISO. */
  fecha: string;
  /** Versión a la que se refiere la reseña. */
  version: string;
}

export interface ResenaConId extends Resena {
  /** Id único de la reseña. */
  id: string;
}

export interface ResenasPorVersion {
  [version: string]: ResenaConId[];
}

export interface ResenasMap {
  [paqueteId: string]: ResenasPorVersion;
}

/** Reseña «plana» (una fila por reseña) para las funciones puras de media. */
export interface ResenaPlana {
  paqueteId: string;
  version: string;
  /** 1–5. */
  estrellas: number;
  texto: string;
  autor: string;
  /** Marca de tiempo (ms). */
  fecha: number;
  editada?: boolean;
}

function mediaDe(lista: ResenaPlana[]): number | null {
  if (lista.length === 0) return null;
  const suma = lista.reduce((acc, r) => acc + r.estrellas, 0);
  return Math.round((suma / lista.length) * 10) / 10;
}

/** Reseñas de un paquete; si se indica versión, solo las de esa versión. */
export function resenasDe(todas: ResenaPlana[], paqueteId: string, version?: string): ResenaPlana[] {
  return todas.filter((r) => r.paqueteId === paqueteId && (version === undefined || r.version === version));
}

/** Media de una versión (1 decimal). `null` = «sin reseñas»: nunca se inventa. */
export function mediaPorVersion(todas: ResenaPlana[], paqueteId: string, version: string): number | null {
  return mediaDe(resenasDe(todas, paqueteId, version));
}

/** Media de todas las versiones de un paquete. `null` = «sin reseñas». */
export function mediaTotal(todas: ResenaPlana[], paqueteId: string): number | null {
  return mediaDe(resenasDe(todas, paqueteId));
}

/** Tu reseña de una versión, si la escribiste. */
export function miResena(
  todas: ResenaPlana[],
  paqueteId: string,
  version: string,
  autor: string,
): ResenaPlana | undefined {
  return resenasDe(todas, paqueteId, version).find((r) => r.autor === autor);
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

function readResenasMap(): ResenasMap {
  const raw = readJson<unknown>(RESENAS_KEY);
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out: ResenasMap = {};
  for (const [paqueteId, versiones] of Object.entries(raw as Record<string, unknown>)) {
    if (!versiones || typeof versiones !== "object" || Array.isArray(versiones)) continue;
    const versionesMap: ResenasPorVersion = {};
    for (const [version, resenas] of Object.entries(versiones as Record<string, unknown>)) {
      if (!Array.isArray(resenas)) continue;
      const validas: ResenaConId[] = [];
      for (const r of resenas) {
        if (!r || typeof r !== "object") continue;
        const e = r as Record<string, unknown>;
        const estrellas = typeof e.estrellas === "number" ? Math.round(e.estrellas) : 0;
        if (estrellas < 1 || estrellas > 5) continue;
        if (typeof e.texto !== "string") continue;
        if (typeof e.autorId !== "string") continue;
        if (typeof e.fecha !== "string") continue;
        if (typeof e.version !== "string") continue;
        if (typeof e.id !== "string") continue;
        validas.push({
          id: e.id,
          estrellas,
          texto: e.texto,
          autorId: e.autorId,
          autorLabel: typeof e.autorLabel === "string" ? e.autorLabel : undefined,
          fecha: e.fecha,
          version: e.version,
        });
      }
      if (validas.length > 0) {
        versionesMap[version] = validas;
      }
    }
    if (Object.keys(versionesMap).length > 0) {
      out[paqueteId] = versionesMap;
    }
  }
  return out;
}

export function getResenasMap(): ResenasMap {
  return readResenasMap();
}

export function getResenasPorVersion(paqueteId: string, version: string): ResenaConId[] {
  return readResenasMap()[paqueteId]?.[version] ?? [];
}

export function getTodasLasResenas(paqueteId: string): ResenaConId[] {
  const porVersion = readResenasMap()[paqueteId];
  if (!porVersion) return [];
  return Object.values(porVersion).flat();
}

function makeResenaId(): string {
  try {
    if (typeof crypto !== "undefined" && "randomUUID" in crypto) return `res-${crypto.randomUUID()}`;
  } catch {
    /* noop */
  }
  return `res-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export interface NuevaResena {
  paqueteId: string;
  version: string;
  estrellas: number;
  texto: string;
  autorId: string;
  autorLabel?: string;
}

export function agregarResena(nueva: NuevaResena): ResenaConId | null {
  if (!isClient()) return null;
  const clamped = Math.max(1, Math.min(5, Math.round(nueva.estrellas)));
  const texto = nueva.texto.trim();
  if (!texto) return null;

  const map = readResenasMap();
  if (!map[nueva.paqueteId]) map[nueva.paqueteId] = {};
  if (!map[nueva.paqueteId][nueva.version]) map[nueva.paqueteId][nueva.version] = [];

  const entry: ResenaConId = {
    id: makeResenaId(),
    estrellas: clamped,
    texto,
    autorId: nueva.autorId,
    autorLabel: nueva.autorLabel,
    fecha: new Date().toISOString(),
    version: nueva.version,
  };

  map[nueva.paqueteId][nueva.version].push(entry);
  writeJson(RESENAS_KEY, map);
  emitLibraryEvent();
  return entry;
}

export function editarResena(paqueteId: string, version: string, resenaId: string, estrellas: number, texto: string): boolean {
  if (!isClient()) return false;
  const clamped = Math.max(1, Math.min(5, Math.round(estrellas)));
  const textoTrim = texto.trim();
  if (!textoTrim) return false;

  const map = readResenasMap();
  const lista = map[paqueteId]?.[version];
  if (!lista) return false;

  const idx = lista.findIndex((r) => r.id === resenaId);
  if (idx === -1) return false;

  lista[idx] = { ...lista[idx], estrellas: clamped, texto: textoTrim, fecha: new Date().toISOString() };
  writeJson(RESENAS_KEY, map);
  emitLibraryEvent();
  return true;
}

export function borrarResena(paqueteId: string, version: string, resenaId: string): boolean {
  if (!isClient()) return false;

  const map = readResenasMap();
  const lista = map[paqueteId]?.[version];
  if (!lista) return false;

  const idx = lista.findIndex((r) => r.id === resenaId);
  if (idx === -1) return false;

  lista.splice(idx, 1);
  if (lista.length === 0) {
    delete map[paqueteId][version];
    if (Object.keys(map[paqueteId]).length === 0) {
      delete map[paqueteId];
    }
  }
  writeJson(RESENAS_KEY, map);
  emitLibraryEvent();
  return true;
}

export function getMiResena(paqueteId: string, version: string, autorId: string): ResenaConId | undefined {
  const lista = getResenasPorVersion(paqueteId, version);
  return lista.find((r) => r.autorId === autorId);
}

export interface EstadisticasVersion {
  version: string;
  total: number;
  media: number;
  distribucion: { [estrellas: number]: number };
}

export function calcularEstadisticasVersion(paqueteId: string, version: string): EstadisticasVersion {
  const resenas = getResenasPorVersion(paqueteId, version);
  const total = resenas.length;
  if (total === 0) {
    return { version, total: 0, media: 0, distribucion: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 } };
  }
  const suma = resenas.reduce((acc, r) => acc + r.estrellas, 0);
  const media = Math.round((suma / total) * 10) / 10;
  const distribucion: { [estrellas: number]: number } = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  for (const r of resenas) {
    distribucion[r.estrellas] = (distribucion[r.estrellas] ?? 0) + 1;
  }
  return { version, total, media, distribucion };
}

export function calcularEstadisticasTotales(paqueteId: string): EstadisticasVersion {
  const resenas = getTodasLasResenas(paqueteId);
  const total = resenas.length;
  if (total === 0) {
    return { version: "todas", total: 0, media: 0, distribucion: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 } };
  }
  const suma = resenas.reduce((acc, r) => acc + r.estrellas, 0);
  const media = Math.round((suma / total) * 10) / 10;
  const distribucion: { [estrellas: number]: number } = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  for (const r of resenas) {
    distribucion[r.estrellas] = (distribucion[r.estrellas] ?? 0) + 1;
  }
  return { version: "todas", total, media, distribucion };
}

export function getVersionesConResenas(paqueteId: string): string[] {
  const porVersion = readResenasMap()[paqueteId];
  if (!porVersion) return [];
  return Object.keys(porVersion).sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
}