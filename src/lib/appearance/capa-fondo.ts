/**
 * Capa del fondo (CAP1223): cuánto tapa la capa oscura del OS al fondo elegido y qué textura lleva encima.
 *
 * Los fondos Spline, WebGL y vídeo siempre han tenido esa capa delante (`opacidad`, 100 % de fábrica); los demás no
 * tenían ninguna (`velo`, 0 % de fábrica). Son dos valores para que cambiar de fondo no herede el del otro.
 * Con los valores de fábrica todo se ve como antes.
 */
import type { CSSProperties } from "react";
import type { AppearanceConfig } from "@/context/appearance-context";

export const TEXTURAS_CAPA = [
  { id: "ninguna", nombre: "Lisa" },
  { id: "grano", nombre: "Grano" },
  { id: "papel", nombre: "Papel" },
  { id: "lino", nombre: "Lino" },
  { id: "puntos", nombre: "Puntos" },
  { id: "rejilla", nombre: "Rejilla" },
  { id: "diagonales", nombre: "Diagonales" },
  { id: "panal", nombre: "Panal" },
  { id: "ondas", nombre: "Ondas" },
] as const;

export type TexturaCapa = (typeof TEXTURAS_CAPA)[number]["id"];

export interface CapaFondo {
  /** 0..1 · capa delante de los fondos Spline, WebGL y vídeo. 1 = como siempre. */
  opacidad: number;
  /** 0..1 · capa delante de los demás fondos. 0 = como siempre. */
  velo: number;
  /** Latido lento de la capa. */
  latido: boolean;
  textura: TexturaCapa;
  /** 0..1 */
  texturaFuerza: number;
  /** 0.5..3 */
  texturaTamano: number;
}

export const CAPA_DEFECTO: Readonly<CapaFondo> = {
  opacidad: 1, velo: 0, latido: true, textura: "ninguna", texturaFuerza: 0.3, texturaTamano: 1,
};

const entre = (v: unknown, lo: number, hi: number, fb: number): number =>
  typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fb;

/** Siempre completa y dentro de sus límites, venga de una configuración antigua o de un tema de otra persona. */
export function normalizarCapa(v: unknown): CapaFondo {
  const c = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  return {
    opacidad: entre(c.opacidad, 0, 1, CAPA_DEFECTO.opacidad),
    velo: entre(c.velo, 0, 1, CAPA_DEFECTO.velo),
    latido: typeof c.latido === "boolean" ? c.latido : CAPA_DEFECTO.latido,
    textura: TEXTURAS_CAPA.find((t) => t.id === c.textura)?.id ?? CAPA_DEFECTO.textura,
    texturaFuerza: entre(c.texturaFuerza, 0, 1, CAPA_DEFECTO.texturaFuerza),
    texturaTamano: entre(c.texturaTamano, 0.5, 3, CAPA_DEFECTO.texturaTamano),
  };
}

const CON_CAPA: ReadonlySet<AppearanceConfig["background"]["type"]> = new Set(["spline", "webgl", "video", "audiomorphic"]);

/** Qué valor gobierna la capa con este tipo de fondo. */
export function ajusteDeCapa(tipo: AppearanceConfig["background"]["type"]): "opacidad" | "velo" {
  return CON_CAPA.has(tipo) ? "opacidad" : "velo";
}

const svg = (ancho: number, alto: number, dentro: string): string =>
  `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='${ancho}' height='${alto}'>${dentro}</svg>`)}")`;

const ruido = (frecuencia: string, corte: string): string =>
  `<filter id='r'><feTurbulence type='fractalNoise' baseFrequency='${frecuencia}' numOctaves='2' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 ${corte}'/></filter><rect width='100%' height='100%' filter='url(#r)'/>`;

const trazo = (d: string): string => `<path d='${d}' fill='none' stroke='black' stroke-width='1'/>`;

/** Dibujo de cada textura como máscara: el color lo pone el tema. */
const MASCARAS: Record<Exclude<TexturaCapa, "ninguna">, { imagen: string; ancho: number; alto: number }> = {
  grano: { imagen: svg(180, 180, ruido("0.9", "3 0 0 0 -1.2")), ancho: 180, alto: 180 },
  papel: { imagen: svg(320, 320, ruido("0.035 0.05", "2.4 0 0 0 -0.9")), ancho: 320, alto: 320 },
  lino: { imagen: svg(6, 6, trazo("M0 1.5H6M1.5 0V6")), ancho: 6, alto: 6 },
  puntos: { imagen: svg(18, 18, "<circle cx='9' cy='9' r='1.4'/>"), ancho: 18, alto: 18 },
  rejilla: { imagen: svg(32, 32, trazo("M0 .5H32M.5 0V32")), ancho: 32, alto: 32 },
  diagonales: { imagen: svg(12, 12, trazo("M-3 3L3 -3M0 12L12 0M9 15L15 9")), ancho: 12, alto: 12 },
  panal: { imagen: svg(28, 48, trazo("M14 0V8L0 16V32L14 40V48M14 8L28 16V32L14 40")), ancho: 28, alto: 48 },
  ondas: { imagen: svg(60, 20, trazo("M0 10Q15 0 30 10T60 10")), ancho: 60, alto: 20 },
};

/** Estilo de la textura, o null si no hay nada que pintar. */
export function estiloTextura(capa: CapaFondo): CSSProperties | null {
  if (capa.textura === "ninguna" || capa.texturaFuerza <= 0) return null;
  const { imagen, ancho, alto } = MASCARAS[capa.textura];
  const tamano = `${Math.round(ancho * capa.texturaTamano)}px ${Math.round(alto * capa.texturaTamano)}px`;
  return {
    // El color del texto del tema, heredado: `--foreground` ya trae su `hsl()` y envolverlo otra vez no pinta nada.
    backgroundColor: "currentColor",
    opacity: capa.texturaFuerza * 0.5,
    maskImage: imagen, maskSize: tamano,
    WebkitMaskImage: imagen, WebkitMaskSize: tamano,
  };
}
