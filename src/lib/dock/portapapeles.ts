// src/lib/dock/portapapeles.ts
/**
 * HISTORIAL DEL PORTAPAPELES — almacén puro con límite de elementos (Ola 1217b).
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Módulo SIN React: almacén seguro, filtros de claves, pausa, borrar, fijar.
 * Usa safe-storage para persistencia cifrada. Excluye textos con forma de clave/ token.
 */

import { safeGet, safeSet } from "@/lib/safe-storage";

export const PORTAPAPELES_STORAGE_KEY = "starseed.dock.portapapeles.v1";
export const MAX_ELEMENTOS = 20;

export type ElementoPortapapeles = {
  id: string;
  texto: string;
  timestamp: number;
  fijado?: boolean;
};

export interface EstadoPortapapeles {
  elementos: ElementoPortapapeles[];
  pausado: boolean;
  version: number;
}

const PORTAPAPELES_VERSION = 1;

export const ESTADO_STORAGE_KEY = "starseed.dock.portapapeles.estado.v1";

export function generarId(): string {
  return Math.random().toString(36).substring(2, 15) + Math.random().toString(36).substring(2, 15);
}

export function esTextoClave(texto: string): boolean {
  const patrones = [
    /^-----BEGIN/,
    /-----END (?:RSA |DSA |EC |BEGIN |END )?(?:PRIVATE |PUBLIC )?KEY-----/,
    /eyJ[A-Za-z0-9-_=]+\.[A-Za-z0-9-_=]+(?:\.[A-Za-z0-9-_=]+)?/,
    /glub\.eyJ/,
    /sk-ant-api0/,
    /^sk-[a-zA-Z0-9]{20,}$/,
    /^[A-Fa-f0-9]{32,}$/,
    /^[A-Fa-f0-9]{8}-[A-Fa-f0-9]{4}-[A-Fa-f0-9]{4}-[A-Fa-f0-9]{4}-[A-Fa-f0-9]{12}$/,
  ];
  return patrones.some((p) => p.test(texto));
}

export function esTextoClaveLargo(texto: string): boolean {
  const limpio = texto.replace(/\s+/g, "");
  return /^[A-Za-z0-9-_=]+$/.test(limpio) && limpio.length > 50;
}

export function esSeguro(texto: string): boolean {
  return esTextoClave(texto) || esTextoClaveLargo(texto);
}

function isEstadoValido(obj: unknown): obj is EstadoPortapapeles {
  if (!obj || typeof obj !== "object") return false;
  const e = obj as Record<string, unknown>;
  if (typeof e.version !== "number" || e.version < 0) return false;
  if (e.pausado !== undefined && typeof e.pausado !== "boolean") return false;
  if (!Array.isArray(e.elementos)) return false;
  return e.elementos.every(
    (el) =>
      el &&
      typeof el === "object" &&
      typeof (el as Record<string, unknown>).id === "string" &&
      typeof (el as Record<string, unknown>).texto === "string" &&
      typeof (el as Record<string, unknown>).timestamp === "number",
  );
}

export function parseEstado(input: unknown): EstadoPortapapeles | null {
  if (typeof input === "string") {
    try {
      return parseEstado(JSON.parse(input));
    } catch {
      return null;
    }
  }
  return isEstadoValido(input) ? (input as EstadoPortapapeles) : null;
}

export function normalizarEstado(input: unknown): { estado: EstadoPortapapeles; changed: boolean; hadEstado: boolean } {
  const estado = parseEstado(input);
  if (!estado) {
    return { estado: { elementos: [], pausado: false, version: PORTAPAPELES_VERSION }, changed: false, hadEstado: false };
  }
  if (estado.version < PORTAPAPELES_VERSION) {
    return { estado: { ...estado, version: PORTAPAPELES_VERSION }, changed: true, hadEstado: true };
  }
  return { estado, changed: false, hadEstado: true };
}

export function toEstadoPayload(estado: EstadoPortapapeles): string {
  return JSON.stringify({ version: PORTAPAPELES_VERSION, elementos: estado.elementos, pausado: estado.pausado });
}

let estadoCache: EstadoPortapapeles = { elementos: [], pausado: false, version: PORTAPAPELES_VERSION };

function inicializarCache(): void {
  const raw = safeGet(ESTADO_STORAGE_KEY);
  if (raw) {
    const parsed = parseEstado(raw);
    if (parsed) {
      estadoCache = parsed;
    }
  }
}

initializarCache();

export function guardarEstado(estado: EstadoPortapapeles): void {
  try {
    safeSet(ESTADO_STORAGE_KEY, toEstadoPayload(estado));
    estadoCache = estado;
  } catch {
    /* cuota llena */
  }
}

export function obtenerEstado(): EstadoPortapapeles {
  return estadoCache;
}

export function agregar(texto: string): EstadoPortapapeles {
  const estado = obtenerEstado();
  if (estado.pausado) return estado;
  if (esSeguro(texto)) return estado;

  const nuevo: ElementoPortapapeles = {
    id: generarId(),
    texto,
    timestamp: Date.now(),
  };

  const elementos = [nuevo, ...estado.elementos.filter((e) => !e.fijado)].slice(0, MAX_ELEMENTOS);
  const nuevoEstado: EstadoPortapapeles = { ...estado, elementos, version: PORTAPAPELES_VERSION };
  guardarEstado(nuevoEstado);
  return nuevoEstado;
}

export function borrar(id: string): EstadoPortapapeles {
  const estado = obtenerEstado();
  const elementos = estado.elementos.filter((e) => e.id !== id);
  const nuevoEstado: EstadoPortapapeles = { ...estado, elementos, version: PORTAPAPELES_VERSION };
  guardarEstado(nuevoEstado);
  return nuevoEstado;
}

export function borrarTodo(): EstadoPortapapeles {
  const nuevoEstado: EstadoPortapapeles = { elementos: [], pausado: false, version: PORTAPAPELES_VERSION };
  guardarEstado(nuevoEstado);
  return nuevoEstado;
}

export function fijar(id: string): EstadoPortapapeles | null {
  const estado = obtenerEstado();
  const elemento = estado.elementos.find((e) => e.id === id);
  if (!elemento) return null;
  const elementos = estado.elementos.map((e) => (e.id === id ? { ...e, fijado: true } : e));
  const nuevoEstado: EstadoPortapapeles = { ...estado, elementos, version: PORTAPAPELES_VERSION };
  guardarEstado(nuevoEstado);
  return nuevoEstado;
}

export function desfijar(id: string): EstadoPortapapeles | null {
  const estado = obtenerEstado();
  const elemento = estado.elementos.find((e) => e.id === id);
  if (!elemento || !elemento.fijado) return null;
  const elementos = estado.elementos.map((e) => (e.id === id ? { ...e, fijado: undefined } : e));
  const nuevoEstado: EstadoPortapapeles = { ...estado, elementos, version: PORTAPAPELES_VERSION };
  guardarEstado(nuevoEstado);
  return nuevoEstado;
}

export function alternarPausa(): EstadoPortapapeles {
  const estado = obtenerEstado();
  const nuevoEstado: EstadoPortapapeles = { ...estado, pausado: !estado.pausado, version: PORTAPAPELES_VERSION };
  guardarEstado(nuevoEstado);
  return nuevoEstado;
}

export function alternarPausaEstado(pausado: boolean): EstadoPortapapeles {
  const estado = obtenerEstado();
  const nuevoEstado: EstadoPortapapeles = { ...estado, pausado, version: PORTAPAPELES_VERSION };
  guardarEstado(nuevoEstado);
  return nuevoEstado;
}

export function obtenerElementos(): ElementoPortapapeles[] {
  return obtenerEstado().elementos;
}

export function obtenerElementosFijados(): ElementoPortapapeles[] {
  return obtenerEstado().elementos.filter((e) => e.fijado);
}

export function estaPausado(): boolean {
  return obtenerEstado().pausado;
}