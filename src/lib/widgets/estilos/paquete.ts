/**
 * Sobre JSON con el que un estilo de widget se guarda en la Biblioteca, se comparte en la Librería o
 * se exporta como archivo: `{ formato: "starseed.estilo-widget", version: 1, creado, estilo }`.
 * Leerlo nunca confía en él: todo pasa por `normalizarEstilo`.
 */
import { normalizarEstilo, PREFIJO_PROPIO, type EstiloWidget } from "./modelo";

export const FORMATO_ESTILO = "starseed.estilo-widget";
export const VERSION_ESTILO = 1;
export const ETIQUETA_ESTILO = "starseed-estilo-widget";
export const MIME_ESTILO = "application/vnd.starseed.estilo-widget+json";
export const MAX_ESTILO_CARACTERES = 20_000;

export function empaquetarEstilo(estilo: EstiloWidget, ahora: Date = new Date()): string {
  return JSON.stringify({ formato: FORMATO_ESTILO, version: VERSION_ESTILO, creado: ahora.toISOString(), estilo }, null, 2);
}

export type LecturaEstilo = { ok: true; estilo: EstiloWidget } | { ok: false; motivo: string };

/** Lee un paquete desde texto u objeto. Nunca lanza; el id que trae se sustituye por uno propio al guardar. */
export function leerPaqueteEstilo(entrada: unknown): LecturaEstilo {
  let v = entrada;
  if (typeof v === "string") {
    if (v.length > MAX_ESTILO_CARACTERES) return { ok: false, motivo: "El archivo es demasiado grande para ser un estilo de widget." };
    try { v = JSON.parse(v); } catch { return { ok: false, motivo: "No es un archivo JSON válido." }; }
  }
  const p = v as { formato?: unknown; version?: unknown; estilo?: unknown } | null;
  if (!p || typeof p !== "object" || p.formato !== FORMATO_ESTILO) return { ok: false, motivo: "No es un estilo de widget de StarSeed." };
  if (typeof p.version !== "number" || p.version > VERSION_ESTILO) return { ok: false, motivo: "Es de una versión más nueva que esta. Actualiza StarSeed para abrirlo." };
  const estilo = normalizarEstilo(p.estilo, `${PREFIJO_PROPIO}importado`);
  return estilo ? { ok: true, estilo: { ...estilo, familia: "propios" } } : { ok: false, motivo: "Al estilo le falta el nombre o el color de fondo." };
}

export function nombreArchivoEstilo(nombre: string): string {
  const limpio = nombre.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 48);
  return `starseed-estilo-${limpio || "widget"}.json`;
}
