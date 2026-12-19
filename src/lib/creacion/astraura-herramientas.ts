// src/lib/creacion/astraura-herramientas.ts
// Herramientas del Centro de Creación para Astraura y la Protomolécula (contrato §4.2).
// Solo DECLARA (nombre, descripción, parámetros, nivel) y traduce la llamada a una orden de `ordenes.ts`;
// la ejecuta la ruta /api/creacion/orden con los niveles de control-remoto. Puro: sin red, disco ni node:*.

import type { Nivel } from "@/lib/control-remoto/niveles";
import { nivelExigido, validarOrden, type OrdenCreacion, type ResultadoValidacion } from "./ordenes";
import { herramientas } from "./registro";

export interface ParametroHerramienta {
  readonly type: "string" | "boolean" | "object";
  readonly description: string;
  readonly enum?: readonly string[];
}

export interface DefinicionHerramientaAstraura {
  readonly nombre: string;
  readonly descripcion: string;
  readonly parametros: {
    readonly type: "object";
    readonly properties: Readonly<Record<string, ParametroHerramienta>>;
    readonly required: readonly string[];
  };
  /** Nivel de control que exige (el mismo que aplica la ruta). */
  readonly nivel: Nivel;
}

const FUNCIONES = ["listar", "abrir", "cerrar", "accion"] as const;
type Funcion = (typeof FUNCIONES)[number];

const ORDEN_MUESTRA: Record<Funcion, OrdenCreacion> = {
  listar: { tipo: "listar" },
  abrir: { tipo: "abrir", id: "x", ventana: false },
  cerrar: { tipo: "cerrar", id: "x" },
  accion: { tipo: "accion", id: "x", nombre: "x", datos: {} },
};

function idsDelRegistro(): string[] {
  return [...new Set(herramientas().map((h) => h.id))];
}

function propiedades(f: Funcion): Record<string, ParametroHerramienta> {
  const id: ParametroHerramienta = { type: "string", description: "Herramienta del Centro de Creación.", enum: idsDelRegistro() };
  if (f === "listar") return {};
  if (f === "abrir") return { id, ventana: { type: "boolean", description: "Abrir como ventana movible en vez de pestaña." } };
  if (f === "cerrar") return { id };
  return {
    id,
    nombre: { type: "string", description: "Acción de la herramienta, en minúsculas y con guiones." },
    datos: { type: "object", description: "Argumentos de la acción." },
  };
}

const DESCRIPCIONES: Record<Funcion, string> = {
  listar: "Lista las herramientas del Centro de Creación disponibles.",
  abrir: "Abre una herramienta del Centro de Creación como pestaña o ventana.",
  cerrar: "Cierra una herramienta abierta del Centro de Creación.",
  accion: "Ejecuta una acción de una herramienta del Centro. Las destructivas piden confirmación.",
};

/** Las funciones del Centro ofrecidas a Astraura y a la Protomolécula. */
export function definicionesCreacion(): DefinicionHerramientaAstraura[] {
  return FUNCIONES.map((f) => ({
    nombre: `creacion_${f}`,
    descripcion: DESCRIPCIONES[f],
    parametros: { type: "object", properties: propiedades(f), required: f === "listar" ? [] : f === "accion" ? ["id", "nombre"] : ["id"] },
    nivel: nivelExigido(ORDEN_MUESTRA[f]),
  }));
}

/** Traduce una llamada de herramienta a una orden validada; nunca lanza. El nivel no se pide desde la llamada. */
export function ordenDesdeLlamada(nombre: string, args: unknown): ResultadoValidacion {
  const f = FUNCIONES.find((x) => `creacion_${x}` === nombre);
  if (!f) return { ok: false, error: `Función desconocida: ${nombre}.` };
  if (typeof args !== "object" || args === null || Array.isArray(args)) return { ok: false, error: "Los argumentos deben ser un objeto." };
  const { nivel: _ignorado, orden: _ignorada, ...resto } = args as Record<string, unknown>;
  const r = validarOrden({ ...resto, orden: f });
  if (r.ok && r.orden.tipo !== "listar" && !idsDelRegistro().includes(r.orden.id)) return { ok: false, error: `Herramienta «${r.orden.id}» fuera del registro.` };
  return r;
}
