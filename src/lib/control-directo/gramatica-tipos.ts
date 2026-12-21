/**
 * Tipos de la gramática de control directo: una orden por línea, ya validada.
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar), `commands.py`.
 *
 * Los nombres de verbo y de argumento son los del original en inglés (`click`, `x`, `button`,
 * `keys`…): así una línea, su objeto y los vectores de prueba de Freefall se leen igual en
 * StarSeed, en el cerebro de Python y en el parser nativo de Rust.
 */

export type BotonRaton = "left" | "right" | "middle";

/** Un elemento de la tabla de accesibilidad o del DOM numerado (`#N`). */
export type ElementoTabla = Record<string, unknown>;

/** La tabla de elementos que el modelo vio en este turno. `table` es su identificador. */
export interface TablaElementos {
  get(n: number): unknown;
  readonly table?: string | null;
}

/** Crea una tabla a partir de sus elementos por número. */
export function tablaDeElementos(items: Record<number | string, ElementoTabla>, table: string | null = null): TablaElementos {
  const mapa = new Map<number, ElementoTabla>();
  for (const [k, v] of Object.entries(items)) mapa.set(Number(k), v);
  return { get: (n: number) => mapa.get(n), table };
}

export interface Punto {
  x: number;
  y: number;
}

export interface Rect extends Punto {
  w: number;
  h: number;
}

export interface Segmento {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface RefElemento {
  el: number;
  element: ElementoTabla;
  table: string | null;
}

/** Argumentos de una línea de dibujo (tinta, formas y tarjeta de respuesta del modo guía). */
export interface ArgsDibujo {
  x?: number;
  y?: number;
  w?: number;
  h?: number;
  r?: number;
  x1?: number;
  y1?: number;
  x2?: number;
  y2?: number;
  pts?: number[][];
  moves?: number[][];
  n?: number;
  label?: string;
  text?: string;
  id?: string;
  color?: string;
  keep?: boolean;
  straight?: boolean;
  icon?: string;
  width?: number;
  speed?: number;
  el?: number;
  element?: ElementoTabla;
  table?: string | null;
}

export interface ArgsTecla {
  key: string;
  modifier?: boolean;
  button?: BotonRaton;
}

export type ArgsTarea = { op: "add"; text: string } | { op: "activate" | "done"; id: number };

/** Argumentos de cada verbo interno. */
export interface ArgsPorVerbo {
  move: Punto;
  double: Punto;
  click: Punto & { button: BotonRaton; count: number };
  drag: Segmento;
  scroll: Punto & { dx: number; dy: number };
  inspect: Rect;
  copy: Rect;
  type: { text: string };
  say: { text: string };
  done: { text: string };
  note: { text: string };
  point: { text: string };
  open: { text: string };
  press: { keys: string[] };
  hold: ArgsTecla;
  release: ArgsTecla;
  wait: { ms: number };
  task: ArgsTarea;
  point_at: Punto & { label: string };
  el_press: RefElemento;
  el_focus: RefElemento;
  el_type: RefElemento & { text: string };
  el_point: RefElemento & { label: string };
  box: ArgsDibujo;
  highlight: ArgsDibujo;
  circle: ArgsDibujo;
  ellipse: ArgsDibujo;
  line: ArgsDibujo;
  arrow: ArgsDibujo;
  stroke: ArgsDibujo;
  step: ArgsDibujo;
  label: ArgsDibujo;
  card: ArgsDibujo;
  text: ArgsDibujo;
  pen: ArgsDibujo;
  marker: ArgsDibujo;
  erase: ArgsDibujo;
  answer: ArgsDibujo;
  clear: ArgsDibujo;
  el_box: ArgsDibujo;
  el_highlight: ArgsDibujo;
  el_circle: ArgsDibujo;
  el_ellipse: ArgsDibujo;
  el_arrow: ArgsDibujo;
  el_step: ArgsDibujo;
  el_label: ArgsDibujo;
  el_card: ArgsDibujo;
  el_answer: ArgsDibujo;
}

export type VerboOrden = keyof ArgsPorVerbo;

/** Una orden válida de un verbo concreto. */
export interface OrdenDe<V extends VerboOrden> {
  tipo: "orden";
  verbo: V;
  args: ArgsPorVerbo[V];
  /** La línea canónica: lo que ven la compuerta, el registro y el ejecutor (siempre en píxeles). */
  raw: string;
  /** Posición de la línea en el flujo (cuenta órdenes y rechazos). */
  indice: number;
  /** La línea tal como la escribió el modelo, cuando `raw` se reescribió (rejilla 0-1000, forma canónica). */
  fuente: string | null;
}

/** Una orden válida de cualquier verbo (unión discriminada por `verbo`). */
export type Orden = { [V in VerboOrden]: OrdenDe<V> }[VerboOrden];

/** Una línea que parece una orden pero no vale: nunca se ejecuta, y el motivo vuelve al planificador. */
export interface Rechazo {
  tipo: "bad_command";
  raw: string;
  motivo: string;
  indice: number;
}

export type Parseado = Orden | Rechazo;

export function esOrden(p: Parseado | null | undefined): p is Orden {
  return !!p && p.tipo === "orden";
}

export function esRechazo(p: Parseado | null | undefined): p is Rechazo {
  return !!p && p.tipo === "bad_command";
}

/** La línea tal como la escribió el modelo (`as_written`). */
export function comoSeEscribio(o: Orden): string {
  return o.fuente ?? o.raw;
}

/** Crea una orden; los argumentos se comprueban contra el verbo. */
export function crearOrden<V extends VerboOrden>(
  verbo: V,
  args: ArgsPorVerbo[V],
  raw: string,
  indice: number,
  fuente: string | null = null,
): Orden {
  const o: OrdenDe<V> = { tipo: "orden", verbo, args, raw, indice, fuente };
  return o as unknown as Orden;
}

export function crearRechazo(raw: string, motivo: string, indice: number): Rechazo {
  return { tipo: "bad_command", raw, motivo, indice };
}
