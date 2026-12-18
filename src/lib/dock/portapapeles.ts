// src/lib/dock/portapapeles.ts
/**
 * HISTORIAL DEL PORTAPAPELES — almacén puro con límite, fijar, borrar, pausar, recopiar.
 * Usa safe-storage (cifrado en el almacén seguro del OS), nunca localStorage en claro.
 * Excluye: campos de contraseña, campos seguros, claves API, JWT, base64/hex largos.
 */
"use client";

import { safeGet, safeSet, safeRemove, STORAGE_DEGRADED_EVENT } from "@/lib/safe-storage";

export const PORTAPAPELES_STORAGE_KEY = "starseed.dock.portapapeles.v1";
export const PORTAPAPELES_MAX_ITEMS = 50;

export type TipoEntrada = "texto" | "url" | "clave";
export type OrigenEntrada = "interno" | "sistema" | "password" | "secure";

export interface EntradaPortapapeles {
  id: string;
  texto: string;
  tipo: TipoEntrada;
  timestamp: number;
  fijado: boolean;
  origen: OrigenEntrada;
}

export interface PortapapelesEstado {
  items: EntradaPortapapeles[];
  pausado: boolean;
  version: number;
}

const VERSION_ESTADO = 1;

function generarId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
}

const URL_REGEX = /^https?:\/\//i;
const CLAVE_PREFIXES = [
  "sk_live_",
  "sk_test_",
  "rk_live_",
  "rk_test_",
  "Bearer ",
  "ghp_",
  "gho_",
  "ghu_",
  "github_pat_",
  "api_key=",
  "apikey:",
  "secret_key=",
  "access_token=",
  "refresh_token=",
];
const JWT_REGEX = /^eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;
const BASE64_LARGO_REGEX = /^[A-Za-z0-9+/]{60,}={0,2}$/;
const HEX_LARGO_REGEX = /^[a-f0-9]{60,}$/i;

export function tipoEntradaPortapapeles(texto: string): TipoEntrada {
  const t = texto.trim();
  if (!t) return "texto";

  if (URL_REGEX.test(t)) return "url";

  const lower = t.toLowerCase();
  for (const pref of CLAVE_PREFIXES) {
    if (lower.startsWith(pref.toLowerCase())) return "clave";
  }

  if (JWT_REGEX.test(t)) return "clave";

  if (BASE64_LARGO_REGEX.test(t) && !t.includes(" ")) return "clave";

  if (HEX_LARGO_REGEX.test(t) && !t.includes(" ")) return "clave";

  return "texto";
}

export function crearEntrada(
  texto: string,
  tipo?: TipoEntrada,
  origen: OrigenEntrada = "interno"
): EntradaPortapapeles {
  return {
    id: generarId(),
    texto,
    tipo: tipo ?? tipoEntradaPortapapeles(texto),
    timestamp: Date.now(),
    fijado: false,
    origen,
  };
}

export function filtrarSeguro(entradas: EntradaPortapapeles[]): EntradaPortapapeles[] {
  return entradas.filter((e) => {
    if (e.tipo === "clave") return false;
    if (e.origen === "password" || e.origen === "secure") return false;
    return true;
  });
}

function cargarEstado(): PortapapelesEstado {
  if (typeof window === "undefined") {
    return { items: [], pausado: false, version: VERSION_ESTADO };
  }
  try {
    const raw = safeGet(PORTAPAPELES_STORAGE_KEY);
    if (!raw) return { items: [], pausado: false, version: VERSION_ESTADO };
    const parsed = JSON.parse(raw) as PortapapelesEstado;
    if (parsed.version !== VERSION_ESTADO) {
      return { items: [], pausado: false, version: VERSION_ESTADO };
    }
    return {
      items: Array.isArray(parsed.items) ? parsed.items : [],
      pausado: Boolean(parsed.pausado),
      version: VERSION_ESTADO,
    };
  } catch {
    return { items: [], pausado: false, version: VERSION_ESTADO };
  }
}

function guardarEstado(estado: PortapapelesEstado): void {
  if (typeof window === "undefined") return;
  safeSet(PORTAPAPELES_STORAGE_KEY, JSON.stringify(estado));
}

function ordenarItems(items: EntradaPortapapeles[]): EntradaPortapapeles[] {
  return [...items].sort((a, b) => {
    if (a.fijado !== b.fijado) return a.fijado ? -1 : 1;
    return b.timestamp - a.timestamp;
  });
}

function aplicarLimite(items: EntradaPortapapeles[]): EntradaPortapapeles[] {
  const ordenados = ordenarItems(items);
  const fijados = ordenados.filter((e) => e.fijado);
  const noFijados = ordenados.filter((e) => !e.fijado);
  const maxNoFijados = Math.max(0, PORTAPAPELES_MAX_ITEMS - fijados.length);
  return [...fijados, ...noFijados.slice(0, maxNoFijados)];
}

export interface PortapapelesStore {
  obtenerTodos: () => EntradaPortapapeles[];
  añadir: (texto: string, origen?: OrigenEntrada) => EntradaPortapapeles | null;
  fijar: (id: string) => boolean;
  desfijar: (id: string) => boolean;
  eliminar: (id: string) => boolean;
  borrarTodo: (incluirFijados?: boolean) => number;
  pausar: () => void;
  reanudar: () => void;
  estaPausado: () => boolean;
  recopiar: (id: string) => string | null;
}

export function crearPortapapelesStore(): PortapapelesStore {
  let estado = cargarEstado();
  let listeners = new Set<() => void>();

  function notificar() {
    for (const fn of listeners) fn();
  }

  function persistir() {
    guardarEstado(estado);
    notificar();
  }

  return {
    obtenerTodos: () => ordenarItems(estado.items),

    añadir: (texto: string, origen: OrigenEntrada = "interno") => {
      if (estado.pausado) return null;
      const entrada = crearEntrada(texto, undefined, origen);
      if (entrada.tipo === "clave") return null;
      if (origen === "password" || origen === "secure") return null;

      estado.items = aplicarLimite([entrada, ...estado.items]);
      persistir();
      return entrada;
    },

    fijar: (id: string) => {
      const idx = estado.items.findIndex((e) => e.id === id);
      if (idx < 0) return false;
      estado.items[idx] = { ...estado.items[idx], fijado: true };
      estado.items = ordenarItems(estado.items);
      persistir();
      return true;
    },

    desfijar: (id: string) => {
      const idx = estado.items.findIndex((e) => e.id === id);
      if (idx < 0) return false;
      estado.items[idx] = { ...estado.items[idx], fijado: false };
      estado.items = ordenarItems(estado.items);
      persistir();
      return true;
    },

    eliminar: (id: string) => {
      const antes = estado.items.length;
      estado.items = estado.items.filter((e) => e.id !== id);
      if (estado.items.length !== antes) {
        persistir();
        return true;
      }
      return false;
    },

    borrarTodo: (incluirFijados = false) => {
      const antes = estado.items.length;
      if (incluirFijados) {
        estado.items = [];
      } else {
        estado.items = estado.items.filter((e) => e.fijado);
      }
      const borrados = antes - estado.items.length;
      if (borrados > 0) persistir();
      return borrados;
    },

    pausar: () => {
      if (!estado.pausado) {
        estado = { ...estado, pausado: true };
        persistir();
      }
    },

    reanudar: () => {
      if (estado.pausado) {
        estado = { ...estado, pausado: false };
        persistir();
      }
    },

    estaPausado: () => estado.pausado,

    recopiar: (id: string) => {
      const entrada = estado.items.find((e) => e.id === id);
      return entrada?.texto ?? null;
    },
  };
}

if (typeof window !== "undefined") {
  window.addEventListener("copy", ((e: ClipboardEvent) => {
    const store = crearPortapapelesStore();
    const texto = e.clipboardData?.getData("text") ?? "";
    if (texto) {
      store.añadir(texto, "interno");
    }
  }) as EventListener);

  window.addEventListener(STORAGE_DEGRADED_EVENT, ((e: CustomEvent<{ key: string }>) => {
    if (e.detail?.key === PORTAPAPELES_STORAGE_KEY) {
      // El almacenamiento se degradó a memoria; el store sigue funcionando
    }
  }) as EventListener);
}