/**
 * reticulum/vinculos — direcciones Reticulum emparejadas y código QR (DSM1222C).
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * Guarda dirección (32 hex) → AlcanceEnlace para la opción `vinculos` de `crearConectorReticulum`.
 * Un vínculo nuevo solo entra (a) por un mensaje que ya llegó por la capa sellada del OS
 * (`canal-sellado.ts`, `recepcion-sellada.ts`) o (b) porque la persona leyó el QR y lo confirmó.
 * La dirección de vuelta de una trama Reticulum NO prueba quién envía: nunca crea vínculos.
 * Formato del QR: `starseed-rns:1:<32 hex>`, sin nombre ni cuenta; `leerQrReticulum` devuelve
 * null ante cualquier otra cosa. Incluye quitar un vínculo.
 */

import type { AlcanceEnlace } from "@/lib/malla/eleccion-enlace";

export type VinculosStore = Record<string, AlcanceEnlace>;

const QR_PREFIX = "starseed-rns:1:";
const HEX32_REGEX = /^[0-9a-f]{32}$/;

function esHex32Valido(h: string): boolean {
  return HEX32_REGEX.test(h);
}

/**
 * Lee un código QR de Reticulum y devuelve la dirección de 32 hex.
 * Devuelve null si el formato no coincide exactamente.
 */
export function leerQrReticulum(qr: string): string | null {
  if (!qr.startsWith(QR_PREFIX)) return null;
  const hex = qr.slice(QR_PREFIX.length);
  return esHex32Valido(hex) ? hex.toLowerCase() : null;
}

/** Almacén compartido de vínculos (singleton para la app). */
const _vinculosCompartidos: VinculosStore = {};

/** Devuelve el almacén compartido de vínculos (para pasar a `crearConectorReticulum`). */
export function getVinculosStore(): VinculosStore {
  return _vinculosCompartidos;
}

/** Crea un almacén vacío de vínculos (para pruebas). */
export function vinculos(): VinculosStore {
  return {};
}

/**
 * Agrega un vínculo si la dirección es válida y no existe ya.
 * Devuelve true si se agregó, false si no (dirección inválida o ya existe).
 */
export function agregarVinculo(store: VinculosStore, direccion: string, alcance: AlcanceEnlace): boolean {
  const dir = direccion.toLowerCase();
  if (!esHex32Valido(dir)) return false;
  if (store[dir]) return false;
  store[dir] = alcance;
  return true;
}

/**
 * Quita un vínculo si existe.
 * Devuelve true si se quitó, false si no existía o la dirección es inválida.
 */
export function quitarVinculo(store: VinculosStore, direccion: string): boolean {
  const dir = direccion.toLowerCase();
  if (!esHex32Valido(dir)) return false;
  if (!store[dir]) return false;
  delete store[dir];
  return true;
}
