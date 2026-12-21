/**
 * Dónde actuaría una línea del plan, en píxeles del viewport: el compañero vuela ahí antes de actuar y,
 * en el ensayo, enseña dónde lo habría hecho sin tocar nada (`BuddyModel.preview(to:)` de Freefall).
 *
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar):
 * `app/Sources/FreefallClient/UI/BuddyModel.swift` (`fly`, `preview`, `point`) y
 * `app/Sources/FreefallCore/Mapping.swift` (cuadro del modelo → pantalla).
 *
 * `#N` se resuelve con la última tabla publicada del DOM (la misma que vio el modelo); las coordenadas
 * se pasan del cuadro del modelo al viewport. Lo que no señala un sitio (type, press, wait, say…) da
 * `null`. SSR-safe; nunca lanza.
 */

import { ALMACEN_DOM } from "./ejecutor-dom";
import { parsearLinea } from "./gramatica";

export interface RectViewport {
  x: number;
  y: number;
  width: number;
  height: number;
}

const RE_ELEMENTO = /(?:^|\s)#(\d{1,4})\b/;
const LADO_PUNTO = 24;

function punto(x: number, y: number, ex: number, ey: number): RectViewport {
  return { x: x * ex - LADO_PUNTO / 2, y: y * ey - LADO_PUNTO / 2, width: LADO_PUNTO, height: LADO_PUNTO };
}

/**
 * @param linea la línea tal como la anotó la sesión (`LineaPlan.linea`).
 * @param cuadro el cuadro en que escribe el modelo; sin él, el propio viewport.
 */
export function objetivoDeLinea(linea: string, cuadro?: { ancho: number; alto: number } | null): RectViewport | null {
  try {
    if (typeof window === "undefined") return null;
    const vw = window.innerWidth || 1;
    const vh = window.innerHeight || 1;
    const c = cuadro && cuadro.ancho > 0 && cuadro.alto > 0 ? cuadro : { ancho: vw, alto: vh };
    const ex = vw / c.ancho;
    const ey = vh / c.alto;

    const m = RE_ELEMENTO.exec(linea);
    if (m) {
      const tabla = ALMACEN_DOM.ultima;
      const entrada = tabla ? ALMACEN_DOM.buscar(tabla, Number(m[1])) : null;
      const el = entrada?.ref;
      if (el && typeof el.getBoundingClientRect === "function" && el.isConnected) {
        const r = el.getBoundingClientRect();
        return { x: r.left, y: r.top, width: r.width, height: r.height };
      }
      if (entrada) {
        const i = entrada.info;
        return { x: i.x * ex, y: i.y * ey, width: i.w * ex, height: i.h * ey };
      }
      return null;
    }

    const p = parsearLinea(linea, { ancho: c.ancho, alto: c.alto });
    if (!p || p.tipo !== "orden") return null;
    switch (p.verbo) {
      case "click":
      case "double":
      case "move":
      case "scroll":
      case "point_at":
        return punto(p.args.x, p.args.y, ex, ey);
      case "drag":
        return punto(p.args.x1, p.args.y1, ex, ey);
      case "inspect":
      case "copy":
        return { x: p.args.x * ex, y: p.args.y * ey, width: p.args.w * ex, height: p.args.h * ey };
      default: {
        const a = p.args as { x?: number; y?: number; w?: number; h?: number };
        if (typeof a.x === "number" && typeof a.y === "number") {
          return typeof a.w === "number" && typeof a.h === "number"
            ? { x: a.x * ex, y: a.y * ey, width: a.w * ex, height: a.h * ey }
            : punto(a.x, a.y, ex, ey);
        }
        return null;
      }
    }
  } catch {
    return null;
  }
}

/** El centro de un rectángulo (adonde apunta la punta del compañero). */
export function centroDe(r: RectViewport): { x: number; y: number } {
  return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
}
