/**
 * coleccion — blob de manifiestos para actualizaciones por el enjambre (ENJ1214C · 2026-12-15).
 * Contrato: `architecture/enjambre-datos.md` §5.
 * Un blob con mime `application/vnd.starseed.coleccion+json` que lista otros blobs (imanes)
 * y un canal de actualización `app/<sistema>/<canal>`.
 * Módulo PURO: solo WebCrypto, sin red, sin disco.
 */

import { parsearIman } from "./iman";
import { textoSeguro, type Ambito } from "./semilla";
import { aBytes, entero, esObjeto, hex64 } from "./util";
import { jsonCanonico } from "./firmas";

export const MIME_COLECCION = "application/vnd.starseed.coleccion+json";
export const MAX_TAMANO_COLECCION = 1024 * 1024; // 1 MiB
export const MAX_GIB = 64n * 1024n * 1024n * 1024n; // 64 GiB

export interface ItemColeccion {
  nombre: string;
  iman: string;
  bytes: number;
  mime?: string;
}

export interface Coleccion {
  v: 1;
  titulo: string;
  canal?: string;
  creada: number;
  items: ItemColeccion[];
}

const RE_CANAL = /^app\/[a-z0-9\-]{1,32}\/[a-z0-9\-]{1,32}$/;
const ORDEN_CAMPOS = ["v", "titulo", "canal", "creada", "items"] as const;
const ORDEN_ITEM = ["nombre", "iman", "bytes", "mime"] as const;

export function canalValido(c: string): boolean {
  if (typeof c !== "string" || c.length > 96) return false;
  return RE_CANAL.test(c);
}

export function validarColeccion(x: unknown): { ok: true; coleccion: Coleccion } | { ok: false; error: string } {
  if (!esObjeto(x) || x.v !== 1) return { ok: false, error: "versión inválida" };

  const titulo = textoSeguro(x.titulo, 120);
  if (!titulo || titulo.length < 1) return { ok: false, error: "título requerido (1..120)" };

  const creada = entero(x.creada, 0, 8.64e15);
  if (creada === null) return { ok: false, error: "fecha de creación inválida" };

  const canal = x.canal;
  if (canal !== undefined && (typeof canal !== "string" || !canalValido(canal))) {
    return { ok: false, error: "canal inválido (formato: app/<sistema>/<canal>)" };
  }

  const items = x.items;
  if (!Array.isArray(items) || items.length < 1 || items.length > 500) {
    return { ok: false, error: "items requeridos (1..500)" };
  }

  const nombres = new Set<string>();
  const validados: ItemColeccion[] = [];

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if (!esObjeto(item)) return { ok: false, error: `item ${i}: no es objeto` };

    const nombre = textoSeguro(item.nombre, 200);
    if (!nombre || nombre.length < 1) return { ok: false, error: `item ${i}: nombre requerido (1..200)` };
    if (nombre.includes("/") || nombre.includes("..")) return { ok: false, error: `item ${i}: nombre con caracteres prohibidos` };
    if (nombres.has(nombre)) return { ok: false, error: `item ${i}: nombre duplicado` };
    nombres.add(nombre);

    const iman = item.iman;
    if (typeof iman !== "string" || !iman.startsWith("starseed:?")) {
      return { ok: false, error: `item ${i}: imán inválido (prefijo starseed:?)` };
    }
    const imanParseado = parsearIman(iman);
    if (!imanParseado) return { ok: false, error: `item ${i}: imán mal formado` };

    const bytes = entero(item.bytes, 0, Number.MAX_SAFE_INTEGER);
    if (bytes === null) return { ok: false, error: `item ${i}: bytes inválido` };
    if (bytes > Number(MAX_GIB)) return { ok: false, error: `item ${i}: bytes excede 64 GiB` };

    let mime: string | undefined;
    if (item.mime !== undefined) {
      const m = textoSeguro(item.mime, 127);
      if (!m) return { ok: false, error: `item ${i}: MIME inválido` };
      mime = m;
    }

    validados.push({ nombre, iman, bytes, mime });
  }

  return { ok: true, coleccion: { v: 1, titulo, canal, creada, items: validados } };
}

export function serializarColeccion(c: Coleccion): Uint8Array {
  const obj: Record<string, unknown> = { v: 1, titulo: c.titulo, creada: c.creada, items: c.items };
  if (c.canal !== undefined) obj.canal = c.canal;
  const json = jsonCanonico(obj, ORDEN_CAMPOS);
  return aBytes(json);
}

export function leerColeccion(bytes: Uint8Array): ReturnType<typeof validarColeccion> {
  if (bytes.length > MAX_TAMANO_COLECCION) return { ok: false, error: "colección excede 1 MiB" };
  let data: unknown;
  try {
    const txt = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    data = JSON.parse(txt);
  } catch {
    return { ok: false, error: "JSON inválido" };
  }
  return validarColeccion(data);
}

export function totalBytes(c: Coleccion): number {
  let total = 0;
  for (const item of c.items) total += item.bytes;
  return total;
}

export function diferencia(
  vieja: Coleccion,
  nueva: Coleccion
): { nuevos: ItemColeccion[]; cambiados: ItemColeccion[]; quitados: string[] } {
  const mapaVieja = new Map(vieja.items.map((i) => [i.nombre, i]));
  const mapaNueva = new Map(nueva.items.map((i) => [i.nombre, i]));

  const nuevos: ItemColeccion[] = [];
  const cambiados: ItemColeccion[] = [];
  const quitados: string[] = [];

  for (const [nombre, item] of mapaNueva) {
    const previo = mapaVieja.get(nombre);
    if (!previo) {
      nuevos.push(item);
    } else if (previo.iman !== item.iman) {
      cambiados.push(item);
    }
  }

  for (const [nombre] of mapaVieja) {
    if (!mapaNueva.has(nombre)) quitados.push(nombre);
  }

  return { nuevos, cambiados, quitados };
}