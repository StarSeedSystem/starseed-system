/**
 * Almacén de tareas del control directo: activa, en cola e historial.
 *
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar):
 * `app/Sources/FreefallCore/TaskBook.swift` (TaskBook: add, activate, dismiss, finish, history).
 * En StarSeed OS: puro, sin disco ni red; suscripción por callback; TTL 30 min en memoria.
 */

export type EstadoTarea = "activa" | "cola" | "hecha";

export interface Tarea {
  id: number;
  texto: string;
  estado: EstadoTarea;
  creadaEn: number;
  activadaEn?: number;
  terminadaEn?: number;
}

interface Snapshot {
  activa: Tarea | null;
  cola: Tarea[];
  hechas: Tarea[];
  version: number;
}

type Oyente = () => void;

const TTL_MS = 30 * 60 * 1000;
const MAX_COLA = 10;
const MAX_HECHAS = 20;

let tareas: Tarea[] = [];
let siguienteId = 1;
let version = 0;
const oyentes = new Set<Oyente>();
let snapshotCache: Snapshot | null = null;

function notificar(): void {
  version++;
  snapshotCache = null;
  for (const fn of oyentes) {
    try {
      fn();
    } catch {
      /* noop */
    }
  }
}

function limpiarAntiguas(): void {
  const ahora = Date.now();
  tareas = tareas.filter((t) => ahora - t.creadaEn < TTL_MS);
}

function podar(): void {
  const cola = tareas.filter((t) => t.estado === "cola");
  const hechas = tareas.filter((t) => t.estado === "hecha");

  if (cola.length > MAX_COLA) {
    const eliminar = cola.slice(0, cola.length - MAX_COLA).map((t) => t.id);
    tareas = tareas.filter((t) => !eliminar.includes(t.id));
  }

  if (hechas.length > MAX_HECHAS) {
    const eliminar = hechas.slice(0, hechas.length - MAX_HECHAS).map((t) => t.id);
    tareas = tareas.filter((t) => !eliminar.includes(t.id));
  }
}

function construirSnapshot(): Snapshot {
  const activa = tareas.find((t) => t.estado === "activa") ?? null;
  const cola = tareas.filter((t) => t.estado === "cola").sort((a, b) => a.creadaEn - b.creadaEn);
  const hechas = tareas
    .filter((t) => t.estado === "hecha")
    .sort((a, b) => (b.terminadaEn ?? 0) - (a.terminadaEn ?? 0));
  return { activa, cola, hechas, version };
}

function getSnapshot(): Snapshot {
  if (snapshotCache) return snapshotCache;
  snapshotCache = construirSnapshot();
  return snapshotCache;
}

/** Añade una tarea nueva a la cola (o la activa si no hay ninguna). */
export function agregarTarea(texto: string): Tarea {
  limpiarAntiguas();
  const activa = tareas.find((t) => t.estado === "activa");
  const nueva: Tarea = {
    id: siguienteId++,
    texto: String(texto).trim().slice(0, 500),
    estado: activa ? "cola" : "activa",
    creadaEn: Date.now(),
    activadaEn: activa ? undefined : Date.now(),
  };
  tareas.push(nueva);
  podar();
  notificar();
  return nueva;
}

/** Activa una tarea de la cola (la activa actual pasa a cola). */
export function activarTarea(id: number): Tarea | null {
  limpiarAntiguas();
  const objetivo = tareas.find((t) => t.id === id && t.estado === "cola");
  if (!objetivo) return null;

  const actual = tareas.find((t) => t.estado === "activa");
  if (actual) {
    actual.estado = "cola";
  }
  objetivo.estado = "activa";
  objetivo.activadaEn = Date.now();
  notificar();
  return objetivo;
}

/** Descarta una tarea (la quita sin marcarla hecha). */
export function descartarTarea(id: number): boolean {
  limpiarAntiguas();
  const idx = tareas.findIndex((t) => t.id === id);
  if (idx === -1) return false;

  const eraActiva = tareas[idx].estado === "activa";
  tareas.splice(idx, 1);

  if (eraActiva) {
    const siguiente = tareas.find((t) => t.estado === "cola");
    if (siguiente) {
      siguiente.estado = "activa";
      siguiente.activadaEn = Date.now();
    }
  }
  notificar();
  return true;
}

/** Termina la tarea activa: pasa a hecha y activa la siguiente de la cola. */
export function terminarTarea(id: number): Tarea | null {
  limpiarAntiguas();
  const idx = tareas.findIndex((t) => t.id === id && t.estado === "activa");
  if (idx === -1) return null;

  const tarea = tareas[idx];
  tarea.estado = "hecha";
  tarea.terminadaEn = Date.now();

  const siguiente = tareas.find((t) => t.estado === "cola");
  if (siguiente) {
    siguiente.estado = "activa";
    siguiente.activadaEn = Date.now();
  }
  podar();
  notificar();
  return tarea;
}

/** Devuelve la tarea activa (o null). */
export function tareaActiva(): Tarea | null {
  return getSnapshot().activa;
}

/** Devuelve las tareas en cola (orden de llegada). */
export function tareasCola(): Tarea[] {
  return getSnapshot().cola;
}

/** Devuelve las últimas tareas hechas (más recientes primero). */
export function tareasHechas(): Tarea[] {
  return getSnapshot().hechas;
}

/** Suscripción a cambios: devuelve función para desuscribirse. */
export function suscribir(fn: Oyente): () => void {
  oyentes.add(fn);
  return () => {
    oyentes.delete(fn);
  };
}

/** Snapshot completo para useSyncExternalStore. */
export function obtenerSnapshot(): Snapshot {
  return getSnapshot();
}

/** Reinicia el almacén (solo para tests). */
export function __reiniciar(): void {
  tareas = [];
  siguienteId = 1;
  version = 0;
  snapshotCache = null;
  notificar();
}

export type { Oyente, Snapshot };