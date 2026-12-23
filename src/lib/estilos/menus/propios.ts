/**
 * Estilos de menú creados o instalados por la persona (EST1222B).
 *
 * Se guardan en `starseed.estilos.menus.v1`, que viaja con la cuenta (`SYNCED_KEYS`). Todo lo que se lee pasa por
 * `normalizarEstiloMenu`. `empaquetar`/`instalar` son lo que usa el tema completo para llevarlos consigo.
 */

import { useSyncExternalStore } from "react";
import { ESTILOS_MENU, estiloMenuDeSerie } from "./catalogo";
import { normalizarEstiloMenu, type EstiloMenu } from "./modelo";

export const CLAVE_MENUS_PROPIOS = "starseed.estilos.menus.v1";
const EVENTO = "starseed:estilos-menus";
export const MAX_PROPIOS = 40;

const VACIO: readonly EstiloMenu[] = [];
let crudoVisto: string | null | undefined;
let lista: readonly EstiloMenu[] = VACIO;

export function leerMenusPropios(): readonly EstiloMenu[] {
  if (typeof window === "undefined") return VACIO;
  let crudo: string | null = null;
  try { crudo = window.localStorage.getItem(CLAVE_MENUS_PROPIOS); } catch { /* sin almacén */ }
  if (crudo === crudoVisto) return lista;
  crudoVisto = crudo;
  try {
    const v: unknown = crudo ? JSON.parse(crudo) : [];
    lista = Array.isArray(v) ? v.map((x) => normalizarEstiloMenu(x)).filter((x): x is EstiloMenu => x !== null).slice(0, MAX_PROPIOS) : VACIO;
  } catch { lista = VACIO; }
  return lista;
}

function guardar(l: readonly EstiloMenu[]): boolean {
  try { window.localStorage.setItem(CLAVE_MENUS_PROPIOS, JSON.stringify(l.slice(0, MAX_PROPIOS))); } catch { return false; }
  window.dispatchEvent(new Event(EVENTO));
  return true;
}

function suscribir(cb: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const eventos = [EVENTO, "storage", "starseed:sync:apply"];
  eventos.forEach((e) => window.addEventListener(e, cb));
  return () => eventos.forEach((e) => window.removeEventListener(e, cb));
}
export function useMenusPropios(): readonly EstiloMenu[] {
  return useSyncExternalStore(suscribir, leerMenusPropios, () => VACIO);
}

/** El estilo con ese id: de serie o de la persona. `null` = el diseño de siempre. */
export function resolverEstiloMenu(id: string | null | undefined, propios: readonly EstiloMenu[]): EstiloMenu | null {
  return id ? estiloMenuDeSerie(id) ?? propios.find((e) => e.id === id) ?? null : null;
}

export function idPropio(): string {
  const azar = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID().slice(0, 8) : Math.random().toString(36).slice(2, 10);
  return `mio-${azar}`;
}

/** Guarda o reemplaza un estilo propio. Un id de serie no se pisa: se guarda como copia. */
export function guardarMenuPropio(e: EstiloMenu): EstiloMenu | null {
  const limpio = normalizarEstiloMenu(estiloMenuDeSerie(e.id) ? { ...e, id: idPropio() } : e);
  if (!limpio) return null;
  const actuales = leerMenusPropios();
  const existe = actuales.some((x) => x.id === limpio.id);
  if (!existe && actuales.length >= MAX_PROPIOS) return null;
  return guardar(existe ? actuales.map((x) => (x.id === limpio.id ? limpio : x)) : [limpio, ...actuales]) ? limpio : null;
}
export function borrarMenuPropio(id: string): void { guardar(leerMenusPropios().filter((e) => e.id !== id)); }

/** Las definiciones que NO son de serie, para que un tema compartido las lleve consigo. */
export function empaquetar(ids: string[]): unknown[] { return leerMenusPropios().filter((e) => ids.includes(e.id)); }
/** Instala las que lleguen con un tema (saneadas, con su id). Devuelve cuántas entraron. */
export function instalar(piezas: unknown[]): number {
  return piezas.map((p) => normalizarEstiloMenu(p)).filter((e): e is EstiloMenu => e !== null && !ESTILOS_MENU.some((s) => s.id === e.id) && guardarMenuPropio(e) !== null).length;
}
