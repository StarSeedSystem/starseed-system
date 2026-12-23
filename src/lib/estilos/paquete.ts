/**
 * Paquete de un estilo suelto (EST1222B) — PURO: el archivo JSON con el que un estilo de menú o un material se guarda
 * en la Biblioteca, se publica en la Librería, se exporta y se instala. Leerlo nunca se fía de él: todo pasa por los
 * normalizadores de su área.
 *
 *   { formato: "starseed.estilo", version: 1, area: "menus" | "material", … }
 *
 * El tema COMPLETO (iconos, menús, material, widgets y fondo juntos) es otro archivo: `tema-completo.ts`.
 */

import { normalizarEstiloMenu, type EstiloMenu } from "./menus/modelo";
import { componerMaterial, leerMaterial } from "./material/material";

export const FORMATO_ESTILO = "starseed.estilo" as const;
export const MIME_ESTILO = "application/vnd.starseed.estilo+json" as const;
export const ETIQUETA_ESTILO = "starseed-estilo" as const;
export const MAX_ESTILO_CARACTERES = 20_000;
export const LICENCIAS_ESTILO = ["Libre · uso y remezcla permitidos", "CC0 · dominio público", "CC BY 4.0 · con atribución", "Solo uso personal"] as const;

export type AreaEstilo = "menus" | "material";
export interface PiezaMaterial { area: "material"; nombre: string; material: string; autor?: string; licencia?: string }
export interface PiezaMenu { area: "menus"; estilo: EstiloMenu }
export type PiezaEstilo = PiezaMenu | PiezaMaterial;

export const nombreDePieza = (p: PiezaEstilo) => (p.area === "menus" ? p.estilo.nombre : p.nombre);
export const autorDePieza = (p: PiezaEstilo) => (p.area === "menus" ? p.estilo.autor : p.autor);

function texto(v: unknown, max: number): string {
  return typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, max) : "";
}

export function firmarPieza(p: PiezaEstilo, datos: { nombre: string; autor?: string; licencia?: string }): PiezaEstilo {
  const nombre = texto(datos.nombre, 40) || nombreDePieza(p);
  const firma = { autor: texto(datos.autor, 60) || undefined, licencia: texto(datos.licencia, 60) || undefined };
  return p.area === "menus" ? { area: "menus", estilo: { ...p.estilo, nombre, ...firma } } : { ...p, nombre, ...firma };
}

export function piezaATexto(p: PiezaEstilo, ahora: Date = new Date()): string {
  return JSON.stringify({ formato: FORMATO_ESTILO, version: 1, creado: ahora.toISOString(), ...p }, null, 2);
}

export function leerPieza(entrada: unknown): { pieza: PiezaEstilo } | { motivo: string } {
  let v: unknown = entrada;
  if (typeof v === "string") {
    if (v.length > MAX_ESTILO_CARACTERES) return { motivo: "El archivo es demasiado grande para ser un estilo." };
    try { v = JSON.parse(v); } catch { return { motivo: "No es un archivo JSON válido." }; }
  }
  const o = v as Record<string, unknown> | null;
  if (!o || typeof o !== "object" || o.formato !== FORMATO_ESTILO) return { motivo: "No es un estilo de menú ni de transparencia de StarSeed." };
  if (o.version !== 1) return { motivo: "Es de una versión más nueva; actualiza StarSeed para abrirlo." };
  if (o.area === "menus") {
    const estilo = normalizarEstiloMenu(o.estilo);
    return estilo ? { pieza: { area: "menus", estilo } } : { motivo: "El estilo de menú no es válido." };
  }
  if (o.area === "material") {
    const material = typeof o.material === "string" ? componerMaterial(leerMaterial(o.material)) : undefined;
    const nombre = texto(o.nombre, 40);
    if (!material || !nombre) return { motivo: "La transparencia o el tono no son válidos." };
    const autor = texto(o.autor, 60), licencia = texto(o.licencia, 60);
    return { pieza: { area: "material", nombre, material, ...(autor ? { autor } : {}), ...(licencia ? { licencia } : {}) } };
  }
  return { motivo: "El archivo no dice qué clase de estilo es." };
}

export function archivoDePieza(p: PiezaEstilo): string {
  const base = nombreDePieza(p).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "estilo";
  return `starseed-${p.area === "menus" ? "menu" : "material"}-${base}.json`;
}
