"use client";

import type { EntityRef } from "@/lib/sync/entity-state";

export type NodoCapa = "maggabox" | "neurona" | "drive" | "otro";

export type InsigniaCapa = "maggabox" | "drive" | "ambos" | "difiere" | "fuera-de-linea";

export interface PunteroCapa {
  id: string;
  nombre: string;
  nodo: NodoCapa;
  rutaRelativa: string;
  driveRootId?: string;
  canal?: string;
  versionManifiesto?: string;
  actualizado?: string;
}

export interface RegistroCapasCuenta {
  capas: PunteroCapa[];
  actualizado: string;
}

export interface EntradaManifiesto {
  id: string;
  nombre: string;
  tipo: "categoria" | "proyecto" | "etapa" | "archivo";
  padreId?: string;
  rutaRelativa: string;
  mime?: string;
  tamaño?: number;
  sha256?: string;
  mtime?: string;
  origen?: "maggabox" | "drive" | "ambos";
  enlaceDrive?: string;
  enlaceMaggabox?: string;
  insignias?: InsigniaCapa[];
}

export interface ArbolCapa {
  categorias: EntradaManifiesto[];
  proyectos: EntradaManifiesto[];
  etapas: EntradaManifiesto[];
  archivos: EntradaManifiesto[];
}

export interface EstadoCapa {
  puntero: PunteroCapa;
  arbol?: ArbolCapa;
  cargando: boolean;
  error?: string;
  fuente: "maggabox" | "drive" | "cache" | "none";
}

export const SEMILLA_PRODUCCION_STARSEED: PunteroCapa = {
  id: "produccion-starseed",
  nombre: "Producción StarSeed",
  nodo: "maggabox",
  rutaRelativa: "capas_privadas/maggasukha/produccion-starseed",
  driveRootId: "1VdO_wGAMjJM4bGoIRIF_WovlZyYMuwqY",
  canal: "Producción audiovisual · diseño",
};

export const CLAVE_REGISTRO_CAPAS = "library-capas";

export function crearRegistroCapasInicial(): RegistroCapasCuenta {
  return {
    capas: [SEMILLA_PRODUCCION_STARSEED],
    actualizado: new Date().toISOString(),
  };
}

export function fusionarRegistrosCapas(
  actual: RegistroCapasCuenta,
  entrante: RegistroCapasCuenta
): RegistroCapasCuenta {
  const mapa = new Map<string, PunteroCapa>();
  for (const c of actual.capas) mapa.set(c.id, c);
  for (const c of entrante.capas) mapa.set(c.id, c);
  return {
    capas: Array.from(mapa.values()),
    actualizado: new Date().toISOString(),
  };
}

export function obtenerInsigniasEntrada(
  entrada: EntradaManifiesto,
  tieneMaggabox: boolean,
  tieneDrive: boolean,
  shaMaggabox?: string,
  shaDrive?: string
): InsigniaCapa[] {
  const insignias: InsigniaCapa[] = [];
  if (tieneMaggabox && tieneDrive) {
    insignias.push("ambos");
    if (shaMaggabox && shaDrive && shaMaggabox !== shaDrive) {
      insignias.push("difiere");
    }
  } else if (tieneMaggabox) {
    insignias.push("maggabox");
  } else if (tieneDrive) {
    insignias.push("drive");
  }
  if (!tieneMaggabox && !tieneDrive) {
    insignias.push("fuera-de-linea");
  }
  return insignias;
}

export function construirArbolDesdeManifiesto(
  entradas: EntradaManifiesto[]
): ArbolCapa {
  const categorias = entradas.filter((e) => e.tipo === "categoria");
  const proyectos = entradas.filter((e) => e.tipo === "proyecto");
  const etapas = entradas.filter((e) => e.tipo === "etapa");
  const archivos = entradas.filter((e) => e.tipo === "archivo");
  return { categorias, proyectos, etapas, archivos };
}

export function filtrarHijos(
  entradas: EntradaManifiesto[],
  padreId: string
): EntradaManifiesto[] {
  return entradas.filter((e) => e.padreId === padreId);
}

export function ordenarPorNombre<T extends { nombre: string }>(items: T[]): T[] {
  return [...items].sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
}

export function obtenerRutaCompleta(
  entrada: EntradaManifiesto,
  todas: EntradaManifiesto[]
): string {
  const partes: string[] = [entrada.nombre];
  let actual: EntradaManifiesto | undefined = entrada;
  while (actual?.padreId) {
    const padre = todas.find((e) => e.id === actual.padreId);
    if (!padre) break;
    partes.unshift(padre.nombre);
    actual = padre;
  }
  return partes.join(" / ");
}

export type ResultadoLecturaCapa =
  | { ok: true; data: EntradaManifiesto[]; fuente: "maggabox" | "drive" }
  | { ok: false; motivo: "sin-nodo" | "sesion-caducada" | "error"; detalle?: string };

async function leerManifiestoDesdeMaggabox(
  rutaRelativa: string
): Promise<ResultadoLecturaCapa> {
  try {
    const base = process.env.NEXT_PUBLIC_MAGGABOX_URL || "http://localhost:4500";
    const url = `${base}/${rutaRelativa}/manifiesto.json`;
    const r = await fetch(url, { next: { revalidate: 60 } });
    if (!r.ok) {
      if (r.status === 404) return { ok: false, motivo: "sin-nodo" };
      return { ok: false, motivo: "error", detalle: `HTTP ${r.status}` };
    }
    const data = (await r.json()) as { entradas?: EntradaManifiesto[] };
    return { ok: true, data: data.entradas || [], fuente: "maggabox" };
  } catch (e) {
    return { ok: false, motivo: "error", detalle: (e as Error)?.message };
  }
}

async function leerManifiestoDesdeDrive(
  driveRootId: string,
  rutaRelativa: string
): Promise<ResultadoLecturaCapa> {
  try {
    const { listarCarpetasRemotas } = await import("@/lib/storage/carpetas-remotas");
    const resultado = await listarCarpetasRemotas("google-drive", driveRootId, "");
    if (!resultado.ok) {
      if (resultado.motivo === "sesion-caducada") {
        return { ok: false, motivo: "sesion-caducada" };
      }
      return { ok: false, motivo: "error", detalle: resultado.detalle };
    }
    const entradas: EntradaManifiesto[] = resultado.carpetas.map((c) => ({
      id: `drive-${c.id}`,
      nombre: c.nombre,
      tipo: "categoria" as const,
      rutaRelativa: `${rutaRelativa}/${c.ruta}`.replace(/^\/+/, ""),
      origen: "drive" as const,
      enlaceDrive: `https://drive.google.com/drive/folders/${c.id}`,
    }));
    return { ok: true, data: entradas, fuente: "drive" };
  } catch (e) {
    return { ok: false, motivo: "error", detalle: (e as Error)?.message };
  }
}

export async function leerCapaDesdeFuentes(
  puntero: PunteroCapa
): Promise<{ entradas: EntradaManifiesto[]; fuente: "maggabox" | "drive" | "cache"; error?: string }> {
  if (puntero.nodo === "maggabox" || puntero.nodo === "neurona") {
    const resultado = await leerManifiestoDesdeMaggabox(puntero.rutaRelativa);
    if (resultado.ok) {
      return { entradas: resultado.data, fuente: resultado.fuente };
    }
    if (puntero.driveRootId) {
      const driveResultado = await leerManifiestoDesdeDrive(puntero.driveRootId, puntero.rutaRelativa);
      if (driveResultado.ok) {
        return { entradas: driveResultado.data, fuente: driveResultado.fuente };
      }
      return { entradas: [], fuente: "cache", error: driveResultado.detalle };
    }
    return { entradas: [], fuente: "cache", error: resultado.detalle };
  }
  if (puntero.nodo === "drive" && puntero.driveRootId) {
    const resultado = await leerManifiestoDesdeDrive(puntero.driveRootId, puntero.rutaRelativa);
    if (resultado.ok) {
      return { entradas: resultado.data, fuente: resultado.fuente };
    }
    return { entradas: [], fuente: "cache", error: resultado.detalle };
  }
  return { entradas: [], fuente: "cache", error: "Nodo no soportado" };
}

export function calcularInsigniasArbol(
  arbol: ArbolCapa,
  entradasMaggabox: EntradaManifiesto[],
  entradasDrive: EntradaManifiesto[]
): ArbolCapa {
  const mapaMaggabox = new Map(entradasMaggabox.map((e) => [e.rutaRelativa, e]));
  const mapaDrive = new Map(entradasDrive.map((e) => [e.rutaRelativa, e]));

  const procesar = (entradas: EntradaManifiesto[]): EntradaManifiesto[] =>
    entradas.map((e) => {
      const mag = mapaMaggabox.get(e.rutaRelativa);
      const drv = mapaDrive.get(e.rutaRelativa);
      const insignias = obtenerInsigniasEntrada(
        e,
        !!mag,
        !!drv,
        mag?.sha256,
        drv?.sha256
      );
      return { ...e, insignias };
    });

  return {
    categorias: procesar(arbol.categorias),
    proyectos: procesar(arbol.proyectos),
    etapas: procesar(arbol.etapas),
    archivos: procesar(arbol.archivos),
  };
}

export async function registrarCapasCuenta(
  ref: EntityRef,
  registro: RegistroCapasCuenta
): Promise<{ ok: boolean; error?: string }> {
  try {
    const { setEntityStateChecked } = await import("@/lib/sync/entity-state");
    const { row, error } = await setEntityStateChecked(ref, CLAVE_REGISTRO_CAPAS, registro);
    if (error) return { ok: false, error };
    return { ok: !!row };
  } catch (e) {
    return { ok: false, error: (e as Error)?.message };
  }
}

export async function obtenerRegistroCapasCuenta(
  ref: EntityRef
): Promise<RegistroCapasCuenta | null> {
  try {
    const { getEntityStateChecked } = await import("@/lib/sync/entity-state");
    const { row, error } = await getEntityStateChecked<RegistroCapasCuenta>(ref, CLAVE_REGISTRO_CAPAS);
    if (error) return null;
    if (!row?.value) return null;
    return row.value;
  } catch {
    return null;
  }
}

export function normalizarEntradasManifiesto(raw: unknown): EntradaManifiesto[] {
  if (!raw || typeof raw !== "object" || !Array.isArray((raw as { entradas?: unknown }).entradas)) {
    return [];
  }
  const data = (raw as { entradas: unknown[] }).entradas;
  return data
    .filter((e): e is Record<string, unknown> => !!e && typeof e === "object")
    .map((e) => ({
      id: String(e.id || ""),
      nombre: String(e.nombre || ""),
      tipo: (e.tipo as EntradaManifiesto["tipo"]) || "archivo",
      padreId: e.padreId ? String(e.padreId) : undefined,
      rutaRelativa: String(e.rutaRelativa || ""),
      mime: e.mime ? String(e.mime) : undefined,
      tamaño: typeof e.tamaño === "number" ? e.tamaño : undefined,
      sha256: e.sha256 ? String(e.sha256) : undefined,
      mtime: e.mtime ? String(e.mtime) : undefined,
      origen: (e.origen as EntradaManifiesto["origen"]) || undefined,
      enlaceDrive: e.enlaceDrive ? String(e.enlaceDrive) : undefined,
      enlaceMaggabox: e.enlaceMaggabox ? String(e.enlaceMaggabox) : undefined,
      insignias: Array.isArray(e.insignias) ? e.insignias.filter((i): i is InsigniaCapa => typeof i === "string") : undefined,
    }))
    .filter((e) => e.id && e.nombre && e.rutaRelativa);
}