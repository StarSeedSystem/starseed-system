/**
 * Geometría de la tinta del modo guía, en píxeles del viewport. Sin DOM.
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar),
 * `DrawGeometry.swift` (colocación, flechas, Catmull-Rom y ritmo de la tinta).
 */
import type { ArgsDibujo, Punto, Rect, Segmento } from "./gramatica-tipos";

export interface Geometria {
  rect: Rect;
  /** Extremos de línea y flecha, o el recorrido del trazo libre y de la tinta. */
  puntos: Punto[];
  /** Donde se sujetan textos, insignias y tarjetas. */
  ancla: Punto;
  centro?: Punto;
  radio?: number;
  /** Flecha: punta, sus dos esquinas traseras y el control de la curva (null si es recta). */
  punta?: { en: Punto; esquinas: [Punto, Punto]; control: Punto | null };
}

const p = (x: number, y: number): Punto => ({ x, y });
const caja = (x: number, y: number, w: number, h: number): Rect => ({ x, y, w, h });
const inflar = (r: Rect, dx: number, dy = dx): Rect => caja(r.x - dx, r.y - dy, r.w + 2 * dx, r.h + 2 * dy);
const centroDe = (r: Rect): Punto => p(r.x + r.w / 2, r.y + r.h / 2);
const hacer = (rect: Rect, ancla = p(rect.x + rect.w / 2, rect.y + rect.h), puntos: Punto[] = []): Geometria => ({ rect, puntos, ancla });

export function envolvente(pts: Punto[]): Rect {
  const xs = pts.map((q) => q.x), ys = pts.map((q) => q.y);
  return caja(Math.min(...xs), Math.min(...ys), Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
}

/** Control de la flecha curva (cuadrática): se abomba hacia arriba de la pantalla. */
export function controlFlecha(a: Punto, b: Punto, recta = false): Punto | null {
  const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
  if (recta || d <= 1) return null;
  let nx = -dy / d, ny = dx / d;
  if (ny > 0 || (ny === 0 && nx > 0)) [nx, ny] = [-nx, -ny];
  const curva = Math.min(d * 0.2, 80);
  return p((a.x + b.x) / 2 + nx * curva, (a.y + b.y) / 2 + ny * curva);
}

function flecha(a: Punto, b: Punto, recta: boolean, ancla: Punto): Geometria {
  const control = controlFlecha(a, b, recta), desde = control ?? a;
  const angulo = Math.atan2(b.y - desde.y, b.x - desde.x), abre = Math.PI / 7;
  const esquina = (g: number) => p(b.x - Math.cos(g) * 14, b.y - Math.sin(g) * 14);
  return { ...hacer(envolvente([a, b]), ancla, [a, b]), punta: { en: b, esquinas: [esquina(angulo - abre), esquina(angulo + abre)], control } };
}

/** Una flecha que llega desde fuera del elemento (arriba a la izquierda primero) y para antes del borde. */
export function flechaAElemento(el: Rect, vista?: { w: number; h: number }, alcance = 90): [Punto, Punto] {
  const c = centroDe(el);
  const desde = ([dx, dy]: number[]) => p((dx < 0 ? el.x : el.x + el.w) + dx * alcance, (dy < 0 ? el.y : el.y + el.h) + dy * alcance * 0.6);
  const dentro = (q: Punto) => !vista || (q.x >= 12 && q.y >= 12 && q.x < vista.w - 12 && q.y < vista.h - 12);
  const a = [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(desde).find(dentro) ?? p(el.x - alcance, el.y - alcance * 0.6);
  const r = inflar(el, 6), dx = a.x - c.x, dy = a.y - c.y;
  const t = Math.min(dx ? r.w / 2 / Math.abs(dx) : Infinity, dy ? r.h / 2 / Math.abs(dy) : Infinity, 1);
  return [a, p(c.x + dx * t, c.y + dy * t)];
}

const circulo = (c: Punto, r: number): Geometria => ({ ...hacer(caja(c.x - r, c.y - r, 2 * r, 2 * r)), centro: c, radio: r });
const insignia = (q: Punto): Geometria => hacer(caja(q.x - 13, q.y - 13, 26, 26), q);

/** Dónde cae una línea con coordenadas; `null` en `answer "..."`: el sitio lo elige quien pinta. */
export function colocar(forma: string, a: ArgsDibujo): Geometria | null {
  const { x, y, w, h, r, x1, y1, x2, y2 } = a;
  if (w !== undefined && h !== undefined) return hacer(caja(x!, y!, w, h));
  if (r !== undefined) return circulo(p(x!, y!), r);
  if (x1 !== undefined) {
    const ini = p(x1, y1!), fin = p(x2!, y2!);
    return forma === "arrow" ? flecha(ini, fin, !!a.straight, ini) : hacer(envolvente([ini, fin]), undefined, [ini, fin]);
  }
  let pts = a.pts?.map(([px, py]) => p(px, py));
  if (a.moves) {
    let q = p(x!, y!);
    pts = [q, ...a.moves.map(([dx, dy]) => (q = p(q.x + dx, q.y + dy)))];
  }
  if (pts) return hacer(envolvente(pts), undefined, pts);
  return x === undefined ? null : insignia(p(x, y!));
}

/** Dónde cae una forma sobre un elemento (`#N`). */
export function colocarEnElemento(forma: string, el: Rect, vista?: { w: number; h: number }): Geometria | null {
  const medio = centroDe(el);
  if (forma === "box" || forma === "highlight") return hacer(inflar(el, 4));
  if (forma === "ellipse") return hacer(inflar(el, 10, 8));
  if (forma === "circle") return circulo(medio, Math.hypot(el.w, el.h) / 2 + 4);
  if (forma === "arrow") {
    const [a, b] = flechaAElemento(el, vista);
    return flecha(a, b, false, a);
  }
  if (forma === "step") return insignia(p(el.x - 4, medio.y));
  if (forma === "label") return hacer(el, p(medio.x, el.y + el.h + 6));
  return forma === "card" || forma === "answer" ? hacer(el, p(el.x + el.w + 12, el.y)) : null;
}

/** Catmull-Rom: una Bézier cúbica por tramo, pasando por todos los puntos. */
export function suavizar(pts: Punto[]): { c1: Punto; c2: Punto; fin: Punto }[] {
  return pts.slice(1).map((p2, i) => {
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p3 = pts[Math.min(pts.length - 1, i + 2)];
    return { c1: p(p1.x + (p2.x - p0.x) / 6, p1.y + (p2.y - p0.y) / 6), c2: p(p2.x - (p3.x - p1.x) / 6, p2.y - (p3.y - p1.y) / 6), fin: p2 };
  });
}

/** Segundos que tarda la tinta en dibujarse a `velocidad` píxeles por segundo (entre 0,2 y 6). */
export function duracionTinta(pts: Punto[], velocidad = 700): number {
  const tramos: Segmento[] = pts.slice(1).map((b, i) => ({ x1: pts[i].x, y1: pts[i].y, x2: b.x, y2: b.y }));
  const largo = tramos.reduce((s, t) => s + Math.hypot(t.x2 - t.x1, t.y2 - t.y1), 0);
  return Math.min(Math.max(largo / Math.max(velocidad, 1), 0.2), 6);
}
