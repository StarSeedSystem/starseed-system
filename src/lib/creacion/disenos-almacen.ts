"use client";

/**
 * disenos-almacen — Almacenamiento de diseños del Centro de Creación.
 * Módulo puro: sin red, sin node:*, solo localStorage y tipos.
 * Clave sincronizada: starseed.creacion.disenos.v1 (viaja con la cuenta).
 */

import type { LibraryPackage } from "@/lib/library/packages";

export type OrigenDisenoCreacion = "cuenta" | "biblioteca" | "protomolecula" | "variacion";
export type VisibilidadDisenoCreacion = "privada" | "publica" | "malla";

export interface TokensDiseno {
  vars: Record<string, string>;
  materialClass?: string;
  setFondo?: {
    components: Array<{ type: string; id: string; props: Record<string, unknown>; children: unknown[] }>;
    structureVersion: number;
  };
}

export interface DisenoCreacion {
  id: string;
  nombre: string;
  descripcion: string;
  autor: string;
  version: string;
  origen: OrigenDisenoCreacion;
  visibilidad: VisibilidadDisenoCreacion;
  tokens: TokensDiseno;
  fechaCreacion: number;
  fechaActualizacion: number;
}

export interface AlmacenDisenosCreacion {
  getItem(clave: string): string | null;
  setItem(clave: string, valor: string): void;
  removeItem(clave: string): void;
}

export type ResultadoDiseno = { ok: true } | { ok: false; motivo: string };

export const CLAVE_DISENOS_CREACION = "starseed.creacion.disenos.v1";
export const EVENTO_CAMBIO_DISENOS = "starseed:creacion:disenos";

const ORIGENES_VALIDOS: readonly OrigenDisenoCreacion[] = ["cuenta", "biblioteca", "protomolecula", "variacion"];
const VISIBILIDADES_VALIDAS: readonly VisibilidadDisenoCreacion[] = ["privada", "publica", "malla"];

function almacenNavegador(): AlmacenDisenosCreacion | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

function emitirEventoCambio(): void {
  if (typeof window === "undefined") return;
  try {
    window.dispatchEvent(new Event(EVENTO_CAMBIO_DISENOS));
  } catch {
    /* noop */
  }
}

export function tipoVisibilidadValido(v: string): v is VisibilidadDisenoCreacion {
  return VISIBILIDADES_VALIDAS.includes(v as VisibilidadDisenoCreacion);
}

export function tipoOrigenValido(o: string): o is OrigenDisenoCreacion {
  return ORIGENES_VALIDOS.includes(o as OrigenDisenoCreacion);
}

export function esDisenoCreacionValido(d: unknown): ResultadoDiseno {
  const mal = (motivo: string): ResultadoDiseno => ({ ok: false, motivo });
  const x = d as Partial<DisenoCreacion> | null;

  if (!x || typeof x !== "object") return mal("El diseño debe ser un objeto");
  if (typeof x.id !== "string" || !x.id.trim()) return mal("El diseño necesita un id");
  if (x.id.startsWith("fabrica-")) return mal("Un diseño propio no puede usar un id reservado de fábrica");
  if (typeof x.nombre !== "string" || !x.nombre.trim()) return mal("El diseño necesita un nombre");
  if (typeof x.descripcion !== "string") return mal("El diseño necesita una descripción");
  if (typeof x.autor !== "string" || !x.autor.trim()) return mal("El diseño necesita un autor");
  if (typeof x.version !== "string" || !x.version.trim()) return mal("El diseño necesita una versión");
  if (typeof x.origen !== "string" || !tipoOrigenValido(x.origen)) return mal(`Origen inválido: ${String(x.origen)}. Válidos: ${ORIGENES_VALIDOS.join(", ")}`);
  if (typeof x.visibilidad !== "string" || !tipoVisibilidadValido(x.visibilidad)) return mal(`Visibilidad inválida: ${String(x.visibilidad)}. Válidas: ${VISIBILIDADES_VALIDAS.join(", ")}`);
  if (!x.tokens || typeof x.tokens !== "object") return mal("El diseño necesita tokens");
  if (!x.tokens.vars || typeof x.tokens.vars !== "object" || Object.keys(x.tokens.vars).length === 0) return mal("Los tokens necesitan al menos una variable CSS");
  if (typeof x.fechaCreacion !== "number" || !Number.isFinite(x.fechaCreacion) || x.fechaCreacion <= 0) return mal("fechaCreación inválida");
  if (typeof x.fechaActualizacion !== "number" || !Number.isFinite(x.fechaActualizacion) || x.fechaActualizacion <= 0) return mal("fechaActualización inválida");

  return { ok: true };
}

function leerPropios(almacen: AlmacenDisenosCreacion | null): DisenoCreacion[] {
  if (!almacen) return [];
  try {
    const bruto = JSON.parse(almacen.getItem(CLAVE_DISENOS_CREACION) ?? "[]") as unknown;
    if (!Array.isArray(bruto)) return [];
    return bruto.filter((d): d is DisenoCreacion => esDisenoCreacionValido(d).ok);
  } catch {
    return [];
  }
}

export function listarDisenos(almacen?: AlmacenDisenosCreacion): DisenoCreacion[] {
  const al = almacen ?? almacenNavegador();
  return leerPropios(al);
}

export function guardarDiseno(diseno: DisenoCreacion, almacen?: AlmacenDisenosCreacion): ResultadoDiseno {
  const mal = (motivo: string): ResultadoDiseno => ({ ok: false, motivo });
  const validacion = esDisenoCreacionValido(diseno);
  if (!validacion.ok) return validacion;

  const al = almacen ?? almacenNavegador();
  if (!al) return mal("No hay almacenamiento disponible para los diseños");

  const propios = leerPropios(al).filter((d) => d.id !== diseno.id);
  const paraGuardar: DisenoCreacion = {
    ...diseno,
    fechaActualizacion: Date.now(),
  };
  al.setItem(CLAVE_DISENOS_CREACION, JSON.stringify([...propios, paraGuardar]));
  emitirEventoCambio();
  return { ok: true };
}

export function borrarDiseno(id: string, almacen?: AlmacenDisenosCreacion): ResultadoDiseno {
  const mal = (motivo: string): ResultadoDiseno => ({ ok: false, motivo });
  const al = almacen ?? almacenNavegador();
  if (!al) return mal("No hay almacenamiento disponible para los diseños");
  if (!id.trim()) return mal("El id no puede estar vacío");

  const propios = leerPropios(al);
  const restantes = propios.filter((d) => d.id !== id);
  if (restantes.length === propios.length) return mal("No hay ningún diseño propio con ese id");

  al.setItem(CLAVE_DISENOS_CREACION, JSON.stringify(restantes));
  emitirEventoCambio();
  return { ok: true };
}

export function disenoPorId(id: string, almacen?: AlmacenDisenosCreacion): DisenoCreacion | undefined {
  const al = almacen ?? almacenNavegador();
  if (!al) return undefined;
  const propios = leerPropios(al);
  return propios.find((d) => d.id === id);
}

export function empaquetarDisenoParaBiblioteca(diseno: DisenoCreacion): LibraryPackage {
  const payload: Record<string, unknown> = {
    tokens: diseno.tokens,
    visibilidad: diseno.visibilidad,
  };
  if (diseno.tokens.materialClass) payload.materialClass = diseno.tokens.materialClass;
  if (diseno.tokens.setFondo) payload.setFondo = diseno.tokens.setFondo;

  return {
    id: diseno.id,
    kind: "design",
    name: diseno.nombre,
    description: diseno.descripcion,
    icon: "Palette",
    tags: ["diseno-creacion", diseno.origen],
    version: diseno.version,
    author: diseno.autor,
    sourceRepoId: "starseed-creacion",
    free: true,
    payload,
    visibility: diseno.visibilidad === "publica" ? "public" : "private",
  };
}

function generarIdUnico(baseId: string, existentes: DisenoCreacion[]): string {
  let id = baseId;
  let contador = 1;
  const setExistentes = new Set(existentes.map((d) => d.id));
  while (setExistentes.has(id)) {
    id = `${baseId}-${contador}`;
    contador++;
  }
  return id;
}

export function instalarDisenoDesdeBiblioteca(
  paquete: LibraryPackage,
  autorActual: string,
  almacen?: AlmacenDisenosCreacion
): ResultadoDiseno {
  const mal = (motivo: string): ResultadoDiseno => ({ ok: false, motivo });
  const al = almacen ?? almacenNavegador();
  if (!al) return mal("No hay almacenamiento disponible para los diseños");

  if (paquete.kind !== "design") return mal("Solo se pueden instalar paquetes de tipo 'design'");
  if (typeof paquete.payload?.tokens !== "object" || paquete.payload.tokens === null) {
    return mal("El paquete no contiene tokens de diseño válidos");
  }

  const tokens = paquete.payload.tokens as TokensDiseno;
  const visibilidad = (paquete.payload?.visibilidad as VisibilidadDisenoCreacion) ?? "privada";
  const ahora = Date.now();
  const baseId = paquete.id;

  const existentes = leerPropios(al);
  const idUnico = generarIdUnico(baseId, existentes);

  const diseno: DisenoCreacion = {
    id: idUnico,
    nombre: paquete.name,
    descripcion: paquete.description,
    autor: autorActual,
    version: paquete.version,
    origen: "biblioteca",
    visibilidad: tipoVisibilidadValido(visibilidad) ? visibilidad : "privada",
    tokens,
    fechaCreacion: ahora,
    fechaActualizacion: ahora,
  };

  const validacion = esDisenoCreacionValido(diseno);
  if (!validacion.ok) return validacion;

  al.setItem(CLAVE_DISENOS_CREACION, JSON.stringify([...existentes, diseno]));
  emitirEventoCambio();
  return { ok: true };
}