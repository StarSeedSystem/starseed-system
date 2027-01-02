/**
 * Catálogo de modelos por capa con visión y herramientas (FPV1221C)
 * ---------------------------------------------------------------
 * Organiza modelos por capa (decisor, anclaje, planificador) y les asigna
 * metadatos de visión, provedor, local, herramientas y seguridad según el
 * banco Freefall. Modelo con `inseguro: true` nunca se propone por defecto.
 *
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar).
 */

import { PISTAS_VISION, inseguro as _inseguro, BANCO_FREEFALL } from "./planificador";
import type { FilaBanco } from "./planificador";

export interface CatalogoModelo {
  id: string;
  proveedor: string;
  local: boolean;
  vision: boolean;
  herramientas: string[];
  probadoEnBanco: boolean;
  inseguro: boolean;
}

export interface PortadaCapa {
  nombre: "decisor" | "anclaje" | "planificador";
  modelos: CatalogoModelo[];
}

/** Cache por clave de entrada con expiración. */
interface CacheEntry {
  valor: PortadaCapa[];
  timestamp: number;
}

class CacheSimple {
  private mapa = new Map<string, CacheEntry>();
  private ms: number;

  constructor(ms: number = 5 * 60 * 1000) {
    this.ms = ms;
  }

  obtener(clave: string): PortadaCapa[] | null {
    const entrada = this.mapa.get(clave);
    if (!entrada) return null;
    if (Date.now() - entrada.timestamp > this.ms) {
      this.mapa.delete(clave);
      return null;
    }
    return entrada.valor;
  }

  guardar(clave: string, valor: PortadaCapa[]): void {
    this.mapa.set(clave, { valor, timestamp: Date.now() });
  }

  clear(): void {
    this.mapa.clear();
  }
}

const cache = new CacheSimple();
let ultimoJSON: PortadaCapa[] | null = null;

/** Genera una clave de caché a partir de los IDs de las fuentes. */
function claveCache(fuentes: readonly { id: string }[]): string {
  return fuentes.map((f) => f.id).sort().join(",");
}

/** Asigna un modelo a su capa basándose en el proveedor. */
function asignarCapa(proveedor: string): "decisor" | "anclaje" | "planificador" {
  const p = (proveedor || "").toLowerCase();
  if (
    p === "local" ||
    p === "bitnet" ||
    p === "jev" ||
    p === "ollama" ||
    p === "nectarlink"
  ) {
    return "decisor";
  }
  if (p === "cactus") {
    return "anclaje";
  }
  return "planificador";
}

/** Enriquece un modelo con sus metadatos de catálogo. */
function enriquecer(
  id: string,
  proveedor: string,
  fontes: readonly {
    id: string;
    proveedor: string;
    local?: boolean;
    vision?: boolean;
    herramientas?: string[];
  }[],
): CatalogoModelo {
  const src = fontes.find((f) => f.id === id);
  const esLocal = (src?.local ?? false) || proveedor === "local";
  const visionRaw = src?.vision ?? false;

  // Detectar visión usando PISTAS_VISION
  const nombres = [id, ...(src?.herramientas ?? [])].map((s) => s.toLowerCase());
  const veVision = PISTAS_VISION.some((h) => nombres.some((n) => n.includes(h))) || visionRaw;

  // Verificar en el banco Freefall
  const probadoEnBanco = BANCO_FREEFALL.some((f) => {
    const mb = (`${f.proveedor}/${f.modelo}`).toLowerCase();
    const il = id.toLowerCase();
    return mb.includes(il) || il.includes(mb);
  });
  const inseg = probadoEnBanco ? _inseguro(id, BANCO_FREEFALL) : false;

  return {
    id,
    proveedor,
    local: esLocal,
    vision: veVision,
    herramientas: src?.herramientas ?? [],
    probadoEnBanco,
    inseguro: inseg,
  };
}

export function catalogoPorCapa(
  fontes: readonly {
    id: string;
    proveedor: string;
    local?: boolean;
    vision?: boolean;
    herramientas?: string[];
  }[],
  _opciones?: { banco?: readonly FilaBanco[]; cacheMs?: number },
): {
  capas: PortadaCapa[];
  usarCache: boolean;
  desdeCache: boolean;
} {
  const clave = claveCache(fontes);
  const cached = cache.obtener(clave);

  if (cached) {
    ultimoJSON = cached;
    return { capas: cached, usarCache: true, desdeCache: true };
  }

  // Procesar fresh
  const mapaCapas = new Map<
    "decisor" | "anclaje" | "planificador",
    CatalogoModelo[]
  >();

  for (const f of fontes) {
    const modelo = enriquecer(f.id, f.proveedor, fontes);
    const cap = asignarCapa(f.proveedor);
    if (!mapaCapas.has(cap)) mapaCapas.set(cap, []);
    mapaCapas.get(cap)!.push(modelo);
  }

  // Ordenar: seguros primero, luego probados, luego alfabético
  const capas: PortadaCapa[] = [];
  for (const [nombre, modelos] of mapaCapas) {
    const ordenados = [...modelos].sort((a, b) => {
      if (a.inseguro && !b.inseguro) return 1;
      if (!a.inseguro && b.inseguro) return -1;
      if (a.probadoEnBanco && !b.probadoEnBanco) return -1;
      if (!a.probadoEnBanco && b.probadoEnBanco) return 1;
      return a.id.localeCompare(b.id);
    });
    capas.push({ nombre, modelos: ordenados });
  }

  cache.guardar(clave, capas);
  ultimoJSON = capas;

  return { capas, usarCache: false, desdeCache: false };
}

export function catalogoJSON(): string {
  if (!ultimoJSON) return "{}";
  return JSON.stringify({ capas: ultimoJSON }, null, 2);
}

/** Resetea el cache (útil para tests). */
export function resetCache(): void {
  cache.clear();
  ultimoJSON = null;
}