/**
 * DESHACER ACTIVO — una sola puerta de Deshacer/Rehacer para todo el OS (DCK1220A).
 * ════════════════════════════════════════════════════════════════════════════
 * QUÉ: el registro de las pilas de deshacer de los editores abiertos (documento,
 * presentación, tabla, panel en vivo…) y del historial universal del OS.
 * POR QUÉ: los botones Deshacer/Rehacer del dock llamaban al historial del OS, que
 * nadie alimentaba con acciones reversibles: no hacían nada. Cada editor ya tenía su
 * propia pila (Ctrl+Z), pero el dock no la veía. Ahora:
 *   1. manda el editor ACTIVO (el último que se montó o en el que se trabajó) si tiene algo;
 *   2. si no, el historial del OS (acciones reversibles: quitar del dock, …);
 *   3. si nadie tiene nada, el botón se desactiva y dice por qué.
 * Módulo puro (sin React ni `node:*`): lo usan el dock y el gancho
 * `components/navegacion/use-pila-deshacer-activa.ts`.
 */

import type { HistorialAcciones } from "./historial-acciones";

export interface PilaDeshacer {
  /** Nombre corto de dónde se deshace («Documento», «Presentación»…). */
  etiqueta: string;
  puedeDeshacer: () => boolean;
  puedeRehacer: () => boolean;
  deshacer: () => void;
  rehacer: () => void;
}

export interface EstadoLado {
  posible: boolean;
  /** Qué se desharía / reharía (editor o acción del OS). */
  donde?: string;
  /** Si no es posible: por qué, en una frase. */
  motivo?: string;
}

export interface EstadoDeshacer {
  deshacer: EstadoLado;
  rehacer: EstadoLado;
}

type HistorialOS = Pick<HistorialAcciones, "deshacer" | "rehacer" | "puedeDeshacer" | "puedeRehacer" | "etiquetaDeshacer" | "etiquetaRehacer" | "suscribir">;

/** Orden de activación: el último es el editor activo. */
let pilas: Array<{ id: string; pila: PilaDeshacer }> = [];
let historialOS: HistorialOS | null = null;
let bajaHistorial: (() => void) | null = null;
const oyentes = new Set<() => void>();

export function avisarDeshacer() {
  for (const fn of oyentes) {
    try { fn(); } catch { /* un oyente roto no frena a los demás */ }
  }
}

export function suscribirDeshacer(fn: () => void): () => void {
  oyentes.add(fn);
  return () => { oyentes.delete(fn); };
}

/** Registra (o actualiza) la pila de un editor y la pone como activa. Devuelve la baja. */
export function registrarPilaActiva(id: string, pila: PilaDeshacer): () => void {
  pilas = [...pilas.filter((p) => p.id !== id), { id, pila }];
  avisarDeshacer();
  return () => {
    const antes = pilas.length;
    pilas = pilas.filter((p) => p.id !== id);
    if (pilas.length !== antes) avisarDeshacer();
  };
}

/** El usuario trabajó en este editor: pasa a ser el activo. */
export function activarPila(id: string) {
  const i = pilas.findIndex((p) => p.id === id);
  if (i < 0 || i === pilas.length - 1) return;
  const [p] = pilas.splice(i, 1);
  pilas = [...pilas, p];
  avisarDeshacer();
}

/** Conecta el historial universal del OS (lo hace el proveedor del historial). */
export function conectarHistorialOS(h: HistorialOS | null) {
  bajaHistorial?.();
  historialOS = h;
  bajaHistorial = h ? h.suscribir(avisarDeshacer) : null;
  avisarDeshacer();
}

function seguro(fn: () => boolean): boolean {
  try { return fn(); } catch { return false; }
}

function pilaPara(lado: "deshacer" | "rehacer"): PilaDeshacer | null {
  for (let i = pilas.length - 1; i >= 0; i--) {
    const p = pilas[i].pila;
    if (seguro(lado === "deshacer" ? p.puedeDeshacer : p.puedeRehacer)) return p;
  }
  return null;
}

export function estadoDeshacer(): EstadoDeshacer {
  const lado = (cual: "deshacer" | "rehacer"): EstadoLado => {
    const p = pilaPara(cual);
    if (p) return { posible: true, donde: p.etiqueta };
    const os = historialOS;
    if (os && seguro(cual === "deshacer" ? os.puedeDeshacer : os.puedeRehacer)) {
      const et = cual === "deshacer" ? os.etiquetaDeshacer() : os.etiquetaRehacer();
      return { posible: true, donde: et ?? "la última acción" };
    }
    return { posible: false, motivo: cual === "deshacer" ? "No hay nada que deshacer" : "No hay nada que rehacer" };
  };
  return { deshacer: lado("deshacer"), rehacer: lado("rehacer") };
}

function ejecutar(cual: "deshacer" | "rehacer"): boolean {
  const p = pilaPara(cual);
  if (p) {
    p[cual]();
    avisarDeshacer();
    return true;
  }
  const os = historialOS;
  if (os && seguro(cual === "deshacer" ? os.puedeDeshacer : os.puedeRehacer)) {
    os[cual]();
    return true;
  }
  return false;
}

/** Deshace en el editor activo o, si no tiene nada, en el historial del OS. */
export function deshacerGlobal(): boolean {
  return ejecutar("deshacer");
}

export function rehacerGlobal(): boolean {
  return ejecutar("rehacer");
}

/** Solo para pruebas. */
export function _reiniciarDeshacerActivo() {
  bajaHistorial?.();
  bajaHistorial = null;
  historialOS = null;
  pilas = [];
  oyentes.clear();
}
