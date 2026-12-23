/**
 * Estilos de widget PROPIOS de la cuenta (EST1222B): los importados de la Librería, los que generó
 * Astraura y las variaciones que la persona guardó. Viajan con la cuenta (SYNCED_KEYS). Los de
 * fábrica no se guardan aquí: viven en `catalogo.ts`.
 *
 * Qué estilo lleva cada widget NO se guarda aquí, sino en `AppearanceConfig.estilos` y en
 * `widget.settings.estiloId` (src/lib/estilos/seleccion.ts). Borrar un estilo propio deja sus
 * widgets con el diseño de siempre: `buscarEstilo` devuelve null y no se rompe nada.
 */
import { useSyncExternalStore } from "react";
import { estiloDeFabrica } from "./catalogo";
import { normalizarEstilo, PREFIJO_PROPIO, type EstiloWidget } from "./modelo";

export const CLAVE_ESTILOS_PROPIOS = "starseed.widgets.estilos.v1";
export const EVENTO_ESTILOS_PROPIOS = "starseed:widgets-estilos";
export const MAX_ESTILOS_PROPIOS = 60;

const VACIO: readonly EstiloWidget[] = [];
let cacheCrudo: string | null | undefined;
let cache: readonly EstiloWidget[] = VACIO;

export function normalizarLista(v: unknown): EstiloWidget[] {
  const lista = Array.isArray(v) ? v : v && typeof v === "object" ? (v as { estilos?: unknown }).estilos : null;
  if (!Array.isArray(lista)) return [];
  const vistos = new Set<string>();
  const salida: EstiloWidget[] = [];
  for (const x of lista) {
    const e = normalizarEstilo(x);
    // Solo ids propios: un estilo guardado no puede suplantar a uno de fábrica.
    if (!e || !e.id.startsWith(PREFIJO_PROPIO) || vistos.has(e.id)) continue;
    vistos.add(e.id);
    salida.push({ ...e, familia: "propios" });
    if (salida.length >= MAX_ESTILOS_PROPIOS) break;
  }
  return salida;
}

export function leerEstilosPropios(): readonly EstiloWidget[] {
  if (typeof window === "undefined") return VACIO;
  let crudo: string | null;
  try { crudo = window.localStorage.getItem(CLAVE_ESTILOS_PROPIOS); } catch { return VACIO; }
  if (crudo === cacheCrudo) return cache;
  cacheCrudo = crudo;
  try { cache = crudo ? normalizarLista(JSON.parse(crudo)) : VACIO; } catch { cache = VACIO; }
  return cache;
}

function escribir(estilos: readonly EstiloWidget[]): boolean {
  if (typeof window === "undefined") return false;
  try { window.localStorage.setItem(CLAVE_ESTILOS_PROPIOS, JSON.stringify({ version: 1, estilos, ts: Date.now() })); } catch { return false; }
  window.dispatchEvent(new Event(EVENTO_ESTILOS_PROPIOS));
  return true;
}

export function nuevoIdPropio(): string {
  const azar = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID().slice(0, 8) : Math.random().toString(36).slice(2, 10);
  return `${PREFIJO_PROPIO}${Date.now().toString(36)}-${azar}`;
}

export type GuardadoEstilo = { ok: true; estilo: EstiloWidget } | { ok: false; motivo: string };

/** Guarda un estilo como propio. Si ya era propio, lo actualiza; si no, le da un id nuevo. */
export function guardarEstiloPropio(estilo: EstiloWidget): GuardadoEstilo {
  const propio = estilo.id.startsWith(PREFIJO_PROPIO);
  const limpio = normalizarEstilo({ ...estilo, familia: "propios" }, propio ? estilo.id : nuevoIdPropio());
  if (!limpio) return { ok: false, motivo: "Al estilo le falta el nombre o el color de fondo." };
  const previos = leerEstilosPropios();
  const i = previos.findIndex((e) => e.id === limpio.id);
  if (i < 0 && previos.length >= MAX_ESTILOS_PROPIOS) return { ok: false, motivo: `Ya tienes ${MAX_ESTILOS_PROPIOS} estilos propios. Borra alguno para guardar este.` };
  const siguiente = i < 0 ? [limpio, ...previos] : previos.map((e) => (e.id === limpio.id ? limpio : e));
  return escribir(siguiente) ? { ok: true, estilo: limpio } : { ok: false, motivo: "Este navegador no deja guardar datos ahora mismo." };
}

const huella = ({ id: _id, familia: _familia, ...e }: EstiloWidget): string => JSON.stringify(e);

/**
 * Deja un estilo listo para usarse y devuelve el que hay que aplicar: el de fábrica tal cual, el propio que ya era
 * igual, o uno nuevo con id propio. Es la puerta de lo que llega de Astraura, de un archivo o de la Librería,
 * cuyos ids son provisionales.
 */
export function adoptarEstilo(estilo: EstiloWidget): GuardadoEstilo {
  const conocido = buscarEstilo(estilo.id);
  if (conocido && huella(conocido) === huella(estilo)) return { ok: true, estilo: conocido };
  const igual = leerEstilosPropios().find((e) => huella(e) === huella(estilo));
  return igual ? { ok: true, estilo: igual } : guardarEstiloPropio({ ...estilo, id: "nuevo" });
}

/** Definiciones de los estilos propios de una lista de ids, para viajar dentro de un tema completo. */
export function empaquetarEstilosPropios(ids: readonly string[]): EstiloWidget[] {
  return leerEstilosPropios().filter((e) => ids.includes(e.id));
}

/** Instala las definiciones de un tema completo conservando sus ids `mio:`, a los que el tema hace referencia. */
export function instalarEstilos(piezas: readonly unknown[]): number {
  return normalizarLista(piezas).filter((e) => e.id.startsWith(PREFIJO_PROPIO) && guardarEstiloPropio(e).ok).length;
}

export function borrarEstiloPropio(id: string): boolean {
  return escribir(leerEstilosPropios().filter((e) => e.id !== id));
}

/** El estilo de un id, propio o de fábrica; `null` si no se conoce (se pinta el diseño de siempre). */
export function buscarEstilo(id: string | null | undefined, propios: readonly EstiloWidget[] = leerEstilosPropios()): EstiloWidget | null {
  if (!id) return null;
  return estiloDeFabrica(id) ?? propios.find((e) => e.id === id) ?? null;
}

function suscribir(cb: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const eventos = [EVENTO_ESTILOS_PROPIOS, "storage", "starseed:sync:apply"];
  eventos.forEach((e) => window.addEventListener(e, cb));
  return () => eventos.forEach((e) => window.removeEventListener(e, cb));
}

export function useEstilosPropios(): readonly EstiloWidget[] {
  return useSyncExternalStore(suscribir, leerEstilosPropios, () => VACIO);
}
