/**
 * coleccion — manifiestos de colecciones para el Enjambre (ENJ1214C · 2026-11-10).
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Una colección es un blob con mime `application/vnd.starseed.coleccion+json` que lista otros
 * blobs (imanes) y un canal de actualización `app/<sistema>/<canal>`.
 */

import { textoSeguro } from "./semilla";

export const MIME_COLECCION = "application/vnd.starseed.coleccion+json";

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

export function canalValido(c: string): boolean {
  return RE_CANAL.test(c);
}

const MAX_64_GIB = 64 * 1024 * 1024 * 1024;

function nombreValido(n: string): boolean {
  if (n.length < 1 || n.length > 200) return false;
  if (n.includes("/") || n.includes("..")) return false;
  if (/[\u0000-\u001f\u007f-\u009f]/.test(n)) return false;
  return true;
}

function imanValido(iman: string): boolean {
  if (typeof iman !== "string") return false;
  if (iman.length < 20) return false;
  // Formato: starseed:?xt=urn:ss256:<raíz-64-hex-minúsculas>
  const match = iman.match(/^starseed:\?xt=urn:ss256:([0-9a-f]{64})$/i);
  if (!match) return false;
  // Verificar que la raíz sea exactamente 64 caracteres hex
  const raiz = match[1];
  return raiz.length === 64 && /^[0-9a-f]{64}$/.test(raiz);
}

export function validarColeccion(x: unknown): { ok: true; coleccion: Coleccion } | { ok: false; error: string } {
  if (typeof x !== "object" || x === null || Array.isArray(x)) {
    return { ok: false, error: "debe ser un objeto" };
  }
  const obj = x as Record<string, unknown>;
  
  if (obj.v !== 1) {
    return { ok: false, error: "versión debe ser 1" };
  }
  
  if (typeof obj.titulo !== "string" || obj.titulo.length < 1 || obj.titulo.length > 120) {
    return { ok: false, error: "título debe tener 1..120 caracteres" };
  }
  
  if (obj.canal !== undefined) {
    if (typeof obj.canal !== "string" || !canalValido(obj.canal)) {
      return { ok: false, error: "canal inválido" };
    }
  }
  
  if (typeof obj.creada !== "number" || !Number.isSafeInteger(obj.creada) || obj.creada < 0) {
    return { ok: false, error: "creada debe ser un entero ≥ 0" };
  }
  
  if (!Array.isArray(obj.items) || obj.items.length < 1 || obj.items.length > 500) {
    return { ok: false, error: "items debe tener 1..500 elementos" };
  }
  
  const nombresVistos = new Set<string>();
  const items: ItemColeccion[] = [];
  
  for (let i = 0; i < obj.items.length; i++) {
    const it = obj.items[i];
    if (typeof it !== "object" || it === null || Array.isArray(it)) {
      return { ok: false, error: `item ${i} debe ser un objeto` };
    }
    const itemObj = it as Record<string, unknown>;
    
    if (typeof itemObj.nombre !== "string" || !nombreValido(itemObj.nombre)) {
      return { ok: false, error: `item ${i}: nombre inválido` };
    }
    
    if (nombresVistos.has(itemObj.nombre)) {
      return { ok: false, error: `item ${i}: nombre repetido` };
    }
    nombresVistos.add(itemObj.nombre);
    
    if (typeof itemObj.iman !== "string" || !imanValido(itemObj.iman)) {
      return { ok: false, error: `item ${i}: imán inválido` };
    }
    
    if (typeof itemObj.bytes !== "number" || !Number.isSafeInteger(itemObj.bytes) || itemObj.bytes < 0 || itemObj.bytes > MAX_64_GIB) {
      return { ok: false, error: `item ${i}: bytes debe ser entero 0..64 GiB` };
    }
    
    const item: ItemColeccion = {
      nombre: itemObj.nombre,
      iman: itemObj.iman,
      bytes: itemObj.bytes,
    };
    
    if (itemObj.mime !== undefined) {
      if (typeof itemObj.mime !== "string") {
        return { ok: false, error: `item ${i}: mime debe ser string` };
      }
      item.mime = itemObj.mime;
    }
    
    items.push(item);
  }
  
  const coleccion: Coleccion = {
    v: 1,
    titulo: obj.titulo as string,
    creada: obj.creada as number,
    items,
  };
  
  if (typeof obj.canal === "string") {
    coleccion.canal = obj.canal;
  }
  
  return { ok: true, coleccion };
}

const ORDEN = ["v", "titulo", "canal", "creada", "items"] as const;

export function serializarColeccion(c: Coleccion): Uint8Array {
  const obj: Record<string, unknown> = {};
  for (const k of ORDEN) {
    if (c[k] !== undefined) obj[k] = c[k];
  }
  const json = JSON.stringify(obj);
  return new TextEncoder().encode(json);
}

export function leerColeccion(bytes: Uint8Array): ReturnType<typeof validarColeccion> {
  if (bytes.length > 1024 * 1024) {
    return { ok: false, error: "tamaño excede 1 MiB" };
  }
  try {
    const json = new TextDecoder().decode(bytes);
    const x = JSON.parse(json);
    return validarColeccion(x);
  } catch {
    return { ok: false, error: "JSON inválido" };
  }
}

export function totalBytes(c: Coleccion): number {
  let total = 0;
  for (const item of c.items) {
    total += item.bytes;
  }
  return total;
}

export function diferencia(vieja: Coleccion, nueva: Coleccion): { nuevos: ItemColeccion[]; cambiados: ItemColeccion[]; quitados: string[] } {
  const mapaVieja = new Map<string, ItemColeccion>();
  for (const item of vieja.items) {
    mapaVieja.set(item.nombre, item);
  }
  
  const mapaNueva = new Map<string, ItemColeccion>();
  for (const item of nueva.items) {
    mapaNueva.set(item.nombre, item);
  }
  
  const nuevos: ItemColeccion[] = [];
  const cambiados: ItemColeccion[] = [];
  const quitados: string[] = [];
  
  for (const [nombre, item] of mapaNueva) {
    const viejo = mapaVieja.get(nombre);
    if (!viejo) {
      nuevos.push(item);
    } else if (viejo.iman !== item.iman) {
      cambiados.push(item);
    }
  }
  
  for (const nombre of mapaVieja.keys()) {
    if (!mapaNueva.has(nombre)) {
      quitados.push(nombre);
    }
  }
  
  return { nuevos, cambiados, quitados };
}