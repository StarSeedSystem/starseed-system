/**
 * Estilos del Menú StarSeed (EST1222B) — PURO.
 *
 * Un estilo es un DATO: colores en hexadecimal, números acotados y opciones de listas cerradas. Lo pinta
 * `pintar.ts`; aquí no hay CSS ni código, así que un estilo de la Librería o de la IA nunca ejecuta nada.
 * Cada menú (Exocortex arriba, Creación a la izquierda, Control a la derecha y el dock abajo) tiene su color y
 * su motivo dentro del estilo; las funciones y el contenido de los menús no cambian.
 *
 * `normalizarEstiloMenu` es la única puerta de entrada de lo ajeno: recorta, descarta lo desconocido y garantiza
 * que el texto se lea sobre el fondo.
 */

import { ORILLAS_MENU, esIdEstilo, type OrillaMenu } from "../seleccion";

export const ESQUINAS_MENU = ["suaves", "rectas", "amplias", "corte", "hoja", "arco"] as const;
export type EsquinasMenu = (typeof ESQUINAS_MENU)[number];
export const BORDES_MENU = ["fino", "ninguno", "doble", "neon", "grabado", "punteado"] as const;
export type BordeMenu = (typeof BORDES_MENU)[number];
export const MOTIVOS_MENU = [
  "ninguno", "constelacion", "hojas", "olas", "rejilla", "flor", "tejido", "renglones", "lineas",
  "circuito", "montanas", "puntos", "arcos", "burbujas", "rombos", "aurora",
] as const;
export type MotivoMenu = (typeof MOTIVOS_MENU)[number];
export const ENTRADAS_MENU = ["deslizar", "fundir", "flotar", "desplegar"] as const;
export type EntradaMenu = (typeof ENTRADAS_MENU)[number];
export const TIRADORES_MENU = ["pildora", "linea", "gema", "puntos", "hoja"] as const;
export type TiradorMenu = (typeof TIRADORES_MENU)[number];
export const LETRAS_MENU = ["sistema", "redonda", "serif", "geometrica", "maquina"] as const;
export type LetraMenu = (typeof LETRAS_MENU)[number];
export const DENSIDADES_MENU = ["compacta", "normal", "amplia"] as const;
export type DensidadMenu = (typeof DENSIDADES_MENU)[number];

export interface EstiloMenu {
  id: string;
  nombre: string;
  /** Una frase: cómo se siente. */
  caracter: string;
  /** Para quién encaja («tranquila», «creativa»…): sirve para buscar. */
  personalidad: string[];
  fondo: { desde: string; hasta: string; angulo: number };
  /** Color del texto. */
  tinta: string;
  /** 0,55–1: cuánto tapa el menú lo que hay detrás. */
  opacidad: number;
  /** 0–48 px de desenfoque de lo que hay detrás. */
  desenfoque: number;
  acentos: Record<OrillaMenu, string>;
  motivos: Record<OrillaMenu, MotivoMenu>;
  /** 0–1: presencia del motivo. */
  fuerzaMotivo: number;
  /** 0–1: luz de color en el canto y halo exterior. */
  brillo: number;
  borde: BordeMenu;
  esquinas: EsquinasMenu;
  entrada: EntradaMenu;
  tirador: TiradorMenu;
  letra: LetraMenu;
  densidad: DensidadMenu;
  autor?: string;
  licencia?: string;
}

export const LIMITES_MENU = { nombre: 40, caracter: 140, personalidad: 8, palabra: 24, autor: 60, licencia: 60 } as const;

/* ── Color ── */

const HEX = /^#[0-9a-f]{6}$/i;
export function esHex(v: unknown): v is string { return typeof v === "string" && HEX.test(v); }

export function aRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function aHex(rgb: readonly number[]): string {
  return `#${rgb.map((c) => Math.max(0, Math.min(255, Math.round(c))).toString(16).padStart(2, "0")).join("")}`;
}
/** `cuanto` de `b` sobre `a` (0 = a, 1 = b). */
export function mezclar(a: string, b: string, cuanto: number): string {
  const x = aRgb(a), y = aRgb(b);
  return aHex(x.map((c, i) => c + (y[i] - c) * cuanto));
}
export function luminancia(hex: string): number {
  const [r, g, b] = aRgb(hex).map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export function contraste(a: string, b: string): number {
  const x = luminancia(a), y = luminancia(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
/** Acerca `color` a `tinta` hasta que se lea sobre `fondo` con al menos `minimo`. */
export function legible(color: string, fondo: string, tinta: string, minimo = 4.5): string {
  for (let p = 0; p <= 1; p += 0.1) {
    const c = mezclar(color, tinta, p);
    if (contraste(c, fondo) >= minimo) return c;
  }
  return tinta;
}

export function fondoMedio(e: Pick<EstiloMenu, "fondo">): string { return mezclar(e.fondo.desde, e.fondo.hasta, 0.5); }
export function esquemaDe(e: Pick<EstiloMenu, "fondo">): "claro" | "oscuro" {
  return luminancia(fondoMedio(e)) > 0.35 ? "claro" : "oscuro";
}

/* ── Normalizar ── */

function texto(v: unknown, max: number): string {
  return typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, max) : "";
}
function num(v: unknown, min: number, max: number, defecto: number): number {
  return typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : defecto;
}
function deLista<T extends string>(v: unknown, lista: readonly T[], defecto: T): T {
  return lista.includes(v as T) ? (v as T) : defecto;
}
function porOrilla<T>(v: unknown, leer: (x: unknown, o: OrillaMenu) => T): Record<OrillaMenu, T> {
  const o = v && typeof v === "object" ? (v as Record<string, unknown>) : {};
  return Object.fromEntries(ORILLAS_MENU.map((k) => [k, leer(typeof v === "string" ? v : o[k], k)])) as Record<OrillaMenu, T>;
}

export const ACENTOS_STARSEED: Record<OrillaMenu, string> = { zenith: "#22d3ee", horizon: "#10b981", logic: "#f59e0b", anchor: "#f43f5e" };

/** Limpia un estilo ajeno. `null` si no trae ni fondo ni nombre: no hay nada que pintar. */
export function normalizarEstiloMenu(v: unknown, idDefecto?: string): EstiloMenu | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;
  const f = (o.fondo && typeof o.fondo === "object" ? o.fondo : {}) as Record<string, unknown>;
  const nombre = texto(o.nombre, LIMITES_MENU.nombre);
  const id = esIdEstilo(o.id) ? o.id : idDefecto;
  if (!nombre || !esHex(f.desde) || !id) return null;
  const fondo = { desde: f.desde, hasta: esHex(f.hasta) ? f.hasta : f.desde, angulo: num(f.angulo, 0, 360, 160) };
  // Un fondo que va de blanco a negro no deja leer ningún texto entero: se acercan los extremos.
  if (contraste(fondo.desde, fondo.hasta) > 3) fondo.hasta = mezclar(fondo.desde, fondo.hasta, 0.35);
  const seLee = (t: string) => contraste(t, fondo.desde) >= 7 && contraste(t, fondo.hasta) >= 7;
  const claro = esquemaDe({ fondo }) === "claro";
  const tinta = esHex(o.tinta) && seLee(o.tinta) ? o.tinta : claro ? "#10131a" : "#f5f7fb";
  const personalidad = Array.isArray(o.personalidad)
    ? [...new Set(o.personalidad.map((p) => texto(p, LIMITES_MENU.palabra)).filter(Boolean))].slice(0, LIMITES_MENU.personalidad)
    : [];
  const autor = texto(o.autor, LIMITES_MENU.autor);
  const licencia = texto(o.licencia, LIMITES_MENU.licencia);
  return {
    id, nombre, caracter: texto(o.caracter, LIMITES_MENU.caracter), personalidad, fondo, tinta,
    opacidad: num(o.opacidad, 0.55, 1, 0.9),
    desenfoque: num(o.desenfoque, 0, 48, 20),
    acentos: porOrilla(o.acentos, (x, k) => (esHex(x) ? x : ACENTOS_STARSEED[k])),
    motivos: porOrilla(o.motivos, (x) => deLista(x, MOTIVOS_MENU, "ninguno")),
    fuerzaMotivo: num(o.fuerzaMotivo, 0, 1, 0.4),
    brillo: num(o.brillo, 0, 1, 0.3),
    borde: deLista(o.borde, BORDES_MENU, "fino"),
    esquinas: deLista(o.esquinas, ESQUINAS_MENU, "suaves"),
    entrada: deLista(o.entrada, ENTRADAS_MENU, "deslizar"),
    tirador: deLista(o.tirador, TIRADORES_MENU, "pildora"),
    letra: deLista(o.letra, LETRAS_MENU, "sistema"),
    densidad: deLista(o.densidad, DENSIDADES_MENU, "normal"),
    ...(autor ? { autor } : {}),
    ...(licencia ? { licencia } : {}),
  };
}
