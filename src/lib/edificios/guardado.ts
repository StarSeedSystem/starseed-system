/**
 * guardado — Serialización, almacenamiento inyectado y migración para Edificios (EDI1205A).
 * Módulo PURO: sin `node:*`, sin red, sin React.
 */

import type { Edificio } from "./tipos";

export const VERSION_ACTUAL_EDIFICIO = 1;

export interface EdificioAlmacenadoV1 {
  version: 1;
  edificio: Edificio;
}

export type EdificioAlmacenadoAny = EdificioAlmacenadoV1; // Expandible para v2, v3 en el futuro

export interface AlmacenInyectado {
  leer(clave: string): string | null;
  escribir(clave: string, valor: string): void;
  borrar?(clave: string): void;
}

/**
 * Serializa un edificio con su versión actual para almacenamiento.
 */
export function serializarEdificio(edificio: Edificio): string {
  const contenedor: EdificioAlmacenadoV1 = {
    version: VERSION_ACTUAL_EDIFICIO,
    edificio,
  };
  return JSON.stringify(contenedor);
}

/**
 * Migra estructuras de versiones anteriores si es necesario (patrón de migración robusto del OS).
 */
export function migrarEdificioAlmacenado(crudo: unknown): Edificio | null {
  if (!crudo || typeof crudo !== "object") return null;

  const obj = crudo as Record<string, unknown>;

  // Si no tiene campo version, asumimos formato plano o v0
  if (!obj.version) {
    if (obj.id && obj.nombre && Array.isArray(obj.pisos)) {
      return obj as unknown as Edificio;
    }
    return null;
  }

  const version = obj.version;

  if (version === 1) {
    const contenedor = obj as unknown as EdificioAlmacenadoV1;
    return contenedor.edificio ?? null;
  }

  // Futuras migraciones v2 -> v1, etc.
  return null;
}

/**
 * Lee y parsea un edificio desde una cadena JSON, aplicando migración si procede.
 */
export function deserializarEdificio(jsonStr: string): Edificio | null {
  try {
    const parsed = JSON.parse(jsonStr);
    return migrarEdificioAlmacenado(parsed);
  } catch {
    return null;
  }
}

/**
 * Guarda un edificio usando un almacén inyectado.
 */
export function guardarEdificioEnAlmacen(almacen: AlmacenInyectado, clave: string, edificio: Edificio): void {
  const serialized = serializarEdificio(edificio);
  almacen.escribir(clave, serialized);
}

/**
 * Carga un edificio desde un almacén inyectado.
 */
export function cargarEdificioDeAlmacen(almacen: AlmacenInyectado, clave: string): Edificio | null {
  const val = almacen.leer(clave);
  if (!val) return null;
  return deserializarEdificio(val);
}
