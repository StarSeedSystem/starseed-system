/**
 * Capa de tinta: modelo puro de trazos, geometría y límites.
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar),
 * `draw.py` y `drawGeometry.py`.
 *
 * Solo lógica pura: no importa DOM, no lanza procesos, no toca disco.
 * Los colores salen de la paleta Trinity Liquid Cristal cuando Freefall dice
 * un nombre genérico (azul StarSeed `#007fff` por defecto).
 */

import { type Orden, type ArgsDibujo, type Parseado, esOrden, esRechazo } from "./gramatica-tipos";

const COLORS_PALETTE: Readonly<Record<string, string>> = {
  blue: "#007fff",
  red: "#ff4d4d",
  green: "#32cd32",
  yellow: "#ffd700",
  orange: "#ffa500",
  purple: "#994dff",
  pink: "#e667ff",
  cyan: "#66ffff",
  mint: "#a8e6cf",
  teal: "#008080",
  brown: "#a52a2a",
  gray: "#808080",
  white: "#ffffff",
  black: "#000000",
};

const MAX_TRAZOS_POR_TURNO = 6;
const TTL_TRAZO_MS = 300000; // 5 minutos

export type Rect = { x: number; y: number; w: number; h: number };

export type Trazo = {
  id: string;
  verbo: string;
  args: ArgsDibujo;
  creado: number;
  ttl: number;
};

export type ResultadoTinta =
  | { tipo: "ok"; trazo: Trazo }
  | { tipo: "draw_limit"; trazo?: never }
  | { tipo: "clear"; trazos: readonly Trazo[] }
  | { tipo: "erase"; trazo: Trazo | null };

export class CapaTinta {
  private trazos: Trazo[] = [];
  private idCounter = 0;

  aplicar(orden: Orden, rectDe?: (n: number) => Rect | null): ResultadoTinta {
    const verbo = orden.verbo;

    if (verbo === "clear") {
      this.limpiar();
      return { tipo: "clear", trazos: this.obtenerTrazos() };
    }

    if (verbo === "erase") {
      const borrado = this.borrarUltimo();
      return { tipo: "erase", trazo: borrado };
    }

    // Verificar presupuesto de turno
    if (this.trazos.length >= MAX_TRAZOS_POR_TURNO) {
      return { tipo: "draw_limit" };
    }

    // Obtener rectángulo del viewport
    const rect = rectDe ? rectDe(this.idCounter) : null;
    const ancho = rect ? rect.w : 800;
    const alto = rect ? rect.h : 600;

    // Convertir argumentos a píxeles
    const argsPx = this.convertirAPx(orden.args, ancho, alto);

    // Determinar color de la paleta Trinity Liquid Cristal
    const color = this.obtenerColor(argsPx.color);

    const trazo: Trazo = {
      id: `trazo-${++this.idCounter}`,
      verbo,
      args: { ...argsPx, color },
      creado: Date.now(),
      ttl: TTL_TRAZO_MS,
    };

    this.trazos.push(trazo);

    return { tipo: "ok", trazo };
  }

  private convertirAPx(args: ArgsDibujo, ancho: number, alto: number): ArgsDibujo {
    const a: ArgsDibujo = { ...args };

    const convertirCoordenada = (v: number | undefined): number | undefined =>
      v !== undefined ? Math.max(0, Math.min(v, ancho > alto ? ancho : alto)) : undefined;

    if (a.x !== undefined) a.x = convertirCoordenada(a.x);
    if (a.y !== undefined) a.y = convertirCoordenada(a.y);
    if (a.r !== undefined) a.r = Math.max(1, Math.min(a.r, Math.floor((ancho + alto) / 2)));
    if (a.w !== undefined) a.w = Math.max(1, a.w);
    if (a.h !== undefined) a.h = Math.max(1, a.h);
    if (a.x1 !== undefined) a.x1 = convertirCoordenada(a.x1);
    if (a.y1 !== undefined) a.y1 = convertirCoordenada(a.y1);
    if (a.x2 !== undefined) a.x2 = convertirCoordenada(a.x2);
    if (a.y2 !== undefined) a.y2 = convertirCoordenada(a.y2);

    return a;
  }

  private obtenerColor(colorArgs?: string): string {
    if (!colorArgs) return COLORS_PALETTE.blue;

    const nombreLower = colorArgs.toLowerCase();

    // Nombre de color reconocido
    if (nombreLower in COLORS_PALETTE) {
      return COLORS_PALETTE[nombreLower];
    }

    // Intentar hex
    const hex = /^#([0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(colorArgs)
      ? colorArgs
      : null;

    if (hex) {
      return hex.length === 7 ? colorArgs : colorArgs; // 8 hex = RGBA, 6 = RGB
    }

    // Color por defecto
    return COLORS_PALETTE.blue;
  }

  private limpiar(): void {
    this.trazos = [];
  }

  private borrarUltimo(): Trazo | null {
    return this.trazos.pop() ?? null;
  }

  obtenerTrazos(): readonly Trazo[] {
    return this.trazos;
  }
}

export const capaTinta = new CapaTinta();