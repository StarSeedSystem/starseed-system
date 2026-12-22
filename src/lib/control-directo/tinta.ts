/**
 * Capa de tinta del modo guía: modelo puro de trazos, límites y caducidad. Sin DOM, red ni modelo.
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar),
 * `draw.py` (presupuesto) y `DrawGeometry.swift` (`DrawBoard`, colores).
 * Las órdenes llegan ya en píxeles del viewport (la gramática convierte la rejilla): no se reescalan.
 */
import type { CodigoEjecucion } from "./ejecutor-dom";
import { MAX_TRAZOS_POR_TURNO } from "./gramatica";
import { TODOS_VERBOS_DIBUJO, verboBase } from "./gramatica-dibujo";
import type { ArgsDibujo, Orden, Rect } from "./gramatica-tipos";
import { colocar, colocarEnElemento, duracionTinta, type Geometria } from "./tinta-geometria";
import { pareceClave } from "./campo-seguro";

/** Colores por nombre de Freefall; los genéricos (azul, verde, rojo, amarillo) son los de Trinity. */
export const PALETA: Readonly<Record<string, string>> = {
  blue: "#007fff", green: "#39ff14", red: "#dc143c", yellow: "#ffbf00", orange: "#ff9500", mint: "#00c7be",
  teal: "#30b0c7", cyan: "#32ade6", indigo: "#5856d6", purple: "#af52de", pink: "#ff2d55", brown: "#a2845e",
  gray: "#8e8e93", white: "#ffffff", black: "#000000",
};
export const MAX_EN_PANTALLA = 24;
export const MAX_FIJOS = 8;
export const MAX_POR_VENTANA = 24;
export const VENTANA_MS = 10_000;
export const MAX_RESPUESTAS_POR_TURNO = 2;
export const VIDA_MS = 6000;
const APARICION_MS = 450, DESVANECER_MS = 800;

export interface Trazo {
  readonly id: string;
  readonly forma: string;
  readonly args: Readonly<ArgsDibujo>;
  readonly geometria: Geometria | null;
  readonly color: string;
  readonly creado: number;
  /** Milisegundos hasta que empieza a desvanecerse; `Infinity` con `keep` y en las respuestas. */
  readonly ttl: number;
}

export type ResultadoTinta =
  | { ok: true; trazo: Trazo | null; quitados: readonly Trazo[] }
  | { ok: false; codigo: CodigoEjecucion; motivo: string };

const no = (codigo: CodigoEjecucion, motivo: string): ResultadoTinta => ({ ok: false, codigo, motivo: `${codigo}: ${motivo}` });
const toca = (g: Geometria, r: Rect) =>
  (g.rect.x - 2 < r.x + r.w && g.rect.x + g.rect.w + 2 > r.x && g.rect.y - 2 < r.y + r.h && g.rect.y + g.rect.h + 2 > r.y) ||
  (g.ancla.x >= r.x && g.ancla.x < r.x + r.w && g.ancla.y >= r.y && g.ancla.y < r.y + r.h);

export class CapaTinta {
  private lista: Trazo[] = [];
  private serie = 0;
  private enTurno = 0;
  private respuestas = 0;
  private horas: number[] = [];

  constructor(private readonly opciones: { ahora?: () => number; vista?: { w: number; h: number } } = {}) {}

  private readonly ahora = (): number => this.opciones.ahora?.() ?? Date.now();

  nuevoTurno(): void { this.enTurno = this.respuestas = 0; }

  /** Los trazos vivos, del más antiguo al más reciente. */
  trazos(): readonly Trazo[] {
    const t = this.ahora();
    this.lista = this.lista.filter((z) => t <= z.creado + z.ttl + DESVANECER_MS);
    return [...this.lista];
  }

  private quitar(cual: (z: Trazo) => boolean): ResultadoTinta {
    const quitados = this.lista.filter(cual);
    this.lista = this.lista.filter((z) => !quitados.includes(z));
    return { ok: true, trazo: null, quitados };
  }

  aplicar(orden: Orden, rectDe?: (n: number) => Rect | null): ResultadoTinta {
    if (!TODOS_VERBOS_DIBUJO.has(orden.verbo)) return no("bad_command", `${orden.verbo} is not a drawing line`);
    const forma = verboBase(orden.verbo);
    const args = orden.args as ArgsDibujo;
    this.trazos(); // fuera lo caducado antes de contar
    if (forma === "clear") return this.quitar(() => true);
    if (forma === "erase") {
      const { id, x, y, w, h } = args;
      if (id !== undefined) return this.quitar((z) => z.args.id === id);
      if (w !== undefined) return this.quitar((z) => !!z.geometria && toca(z.geometria, { x: x!, y: y!, w, h: h! }));
      const ultimo = this.lista.at(-1); // sin sitio ni nombre: solo el último
      return this.quitar((z) => z === ultimo);
    }
    let geometria: Geometria | null;
    if (args.el === undefined) geometria = colocar(forma, args);
    else {
      const r = rectDe?.(args.el);
      if (!r) return no("stale_target", `element #${args.el} is gone`);
      geometria = colocarEnElemento(forma, r, this.opciones.vista);
    }
    const t = this.ahora();
    this.horas = this.horas.filter((h) => t - h < VENTANA_MS);
    if (this.enTurno >= MAX_TRAZOS_POR_TURNO) return no("draw_limit", `too many drawings this turn (at most ${MAX_TRAZOS_POR_TURNO}); clear or erase first`);
    if (this.horas.length >= MAX_POR_VENTANA) return no("draw_limit", `drawing too fast (at most ${MAX_POR_VENTANA} in ${VENTANA_MS / 1000} s)`);
    if (forma === "answer" && this.respuestas >= MAX_RESPUESTAS_POR_TURNO) return no("draw_limit", `at most ${MAX_RESPUESTAS_POR_TURNO} answer cards per turn`);
    // Mismo @id: se sustituye donde estaba. Si no cabe, sale el más antiguo que no sea fijo.
    const i = args.id === undefined ? -1 : this.lista.findIndex((z) => z.args.id === args.id);
    const fijo = (z: Trazo) => !!z.args.keep;
    if (args.keep && !(i >= 0 && fijo(this.lista[i])) && this.lista.filter(fijo).length >= MAX_FIJOS)
      return no("draw_limit", `at most ${MAX_FIJOS} kept drawings; erase some first`);
    const sobra = i < 0 && this.lista.length >= MAX_EN_PANTALLA ? this.lista.find((z) => !z.args.keep && z.forma !== "answer") : undefined;
    if (i < 0 && this.lista.length >= MAX_EN_PANTALLA && !sobra) return no("draw_limit", `${MAX_EN_PANTALLA} drawings on screen; clear first`);
    const enTinta = forma === "stroke" || forma === "pen" || forma === "marker";
    const aparicion = enTinta && geometria ? duracionTinta(geometria.puntos, args.speed) * 1000 : APARICION_MS;
    const trazo: Trazo = Object.freeze({
      id: `trazo-${++this.serie}`, forma, args: Object.freeze({ ...args }), geometria, creado: t,
      color: args.color?.startsWith("#") ? args.color : PALETA[args.color ?? "blue"] ?? PALETA.blue,
      ttl: args.keep || forma === "answer" ? Infinity : aparicion + VIDA_MS,
    });
    const quitados = i >= 0 ? this.lista.splice(i, 1, trazo) : sobra ? this.lista.splice(this.lista.indexOf(sobra), 1) : [];
    if (i < 0) this.lista.push(trazo);
    this.enTurno++;
    if (forma === "answer") this.respuestas++;
    this.horas.push(t);
    return { ok: true, trazo, quitados };
  }
}

const TOPE_CARACTERES = 2000;

function formatearLabel(label: string | undefined): string {
  if (!label) return "";
  const limpio = label.trim();
  if (pareceClave(limpio)) return "[oculto]";
  return limpio.length > 30 ? limpio.slice(0, 27) + "…" : limpio;
}

function trazoALinea(t: Trazo, idx: number): string {
  const g = t.geometria;
  const label = formatearLabel(t.args.label);
  const sufijo = label ? ` "${label}"` : "";
  const num = `#${idx + 1}`;
  switch (t.forma) {
    case "circle":
      return g?.centro && g.radio !== undefined
        ? `circle at ${Math.round(g.centro.x)},${Math.round(g.centro.y)} r${Math.round(g.radio)} ${num}${sufijo}`
        : `circle ${num}${sufijo}`;
    case "ellipse":
      return g?.rect
        ? `ellipse at ${Math.round(g.rect.x + g.rect.w / 2)},${Math.round(g.rect.y + g.rect.h / 2)} ${Math.round(g.rect.w)}x${Math.round(g.rect.h)} ${num}${sufijo}`
        : `ellipse ${num}${sufijo}`;
    case "box":
    case "highlight":
      return g?.rect
        ? `${t.forma} at ${Math.round(g.rect.x)},${Math.round(g.rect.y)} ${Math.round(g.rect.w)}x${Math.round(g.rect.h)} ${num}${sufijo}`
        : `${t.forma} ${num}${sufijo}`;
    case "arrow":
      return g?.punta?.en && g.puntos[0]
        ? `arrow from ${Math.round(g.puntos[0].x)},${Math.round(g.puntos[0].y)} to ${Math.round(g.punta.en.x)},${Math.round(g.punta.en.y)} ${num}${sufijo}`
        : `arrow ${num}${sufijo}`;
    case "line":
      return g?.puntos.length
        ? `line from ${Math.round(g.puntos[0].x)},${Math.round(g.puntos[0].y)} to ${Math.round(g.puntos[g.puntos.length - 1].x)},${Math.round(g.puntos[g.puntos.length - 1].y)} ${num}${sufijo}`
        : `line ${num}${sufijo}`;
    case "stroke":
    case "pen":
    case "marker":
      return g?.puntos.length
        ? `${t.forma} ${g.puntos.length} pts from ${Math.round(g.puntos[0].x)},${Math.round(g.puntos[0].y)} ${num}${sufijo}`
        : `${t.forma} ${num}${sufijo}`;
    case "step":
      return g?.ancla
        ? `step ${t.args.n ?? idx + 1} at ${Math.round(g.ancla.x)},${Math.round(g.ancla.y)} ${num}${sufijo}`
        : `step ${t.args.n ?? idx + 1} ${num}${sufijo}`;
    case "label":
      return g?.ancla
        ? `label at ${Math.round(g.ancla.x)},${Math.round(g.ancla.y)} ${num}${sufijo}`
        : `label ${num}${sufijo}`;
    case "card":
      return g?.rect
        ? `card at ${Math.round(g.rect.x)},${Math.round(g.rect.y)} ${num}${sufijo}`
        : `card ${num}${sufijo}`;
    case "text":
      return g?.ancla
        ? `text at ${Math.round(g.ancla.x)},${Math.round(g.ancla.y)} ${num}${sufijo}`
        : `text ${num}${sufijo}`;
    case "answer":
      return `answer ${num}`;
    default:
      return `${t.forma} ${num}${sufijo}`;
  }
}

export function resumenTintaParaModelo(trazos: readonly Trazo[], max = 12, verDibujos = false): string {
  if (!verDibujos || trazos.length === 0) return "";
  const seleccion = trazos.slice(-max);
  const lineas = seleccion.map((t, i) => trazoALinea(t, trazos.length - seleccion.length + i));
  let resumen = "Your drawings (latest last):\n" + lineas.join("\n");
  if (resumen.length > TOPE_CARACTERES) {
    resumen = resumen.slice(0, TOPE_CARACTERES - 3) + "…";
  }
  return resumen;
}
