/**
 * Mapeo de coordenadas y plan de eventos del control directo. Puro: sin DOM, sin red, nunca lanza
 * salvo `planificarEventos` sin mapeo (como el original, que lo trata como orden imposible).
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar):
 * `act/mapping.py` y `Mapping.swift` (cuadro → puntos globales), `act/events.py` y `EventPlan.swift`
 * (`plan_events`, `HeldState`, `release_all`), `SeenCommands.swift` (órdenes ya vistas) y
 * `act/executor.py` (`type_refusal`).
 *
 * El modelo ve un cuadro de W × H píxeles. Dentro de StarSeed el «display» es el viewport (puntos =
 * píxeles CSS, origen arriba a la izquierda); en la propia neurona es una pantalla del sistema en
 * puntos (Retina/DPI se resuelven mapeando a puntos, nunca a píxeles de respaldo); hacia otra neurona
 * es la pantalla remota en unidades 0-1. La rejilla 0-1000 ya la convierte el parser a píxeles del
 * cuadro (`rejillaACuadro`); aquí solo se mapea cuadro → destino.
 */

import { CODIGOS_TECLA, MODIFICADORES, banderasDe } from "./gramatica-teclas";
import { REJILLA } from "./gramatica-dibujo";
import type { Orden } from "./gramatica-tipos";

// ── Pantallas y mapeo ─────────────────────────────────────────────────────────

/** Una pantalla en puntos globales: origen en la esquina superior izquierda de la principal, Y hacia abajo. */
export interface GeometriaPantalla {
  id: number;
  x: number;
  y: number;
  anchoPt: number;
  altoPt: number;
  escala: number;
}

export function pantallaContiene(p: GeometriaPantalla, gx: number, gy: number): boolean {
  return gx >= p.x && gx < p.x + p.anchoPt && gy >= p.y && gy < p.y + p.altoPt;
}

/** Tamaño de un cuadro cuyo lado largo no pasa de `ladoMax` píxeles (`frame_size`). */
export function tamanoCuadro(anchoPt: number, altoPt: number, escala: number, ladoMax = 1280): [number, number] {
  const pw = anchoPt * escala;
  const ph = altoPt * escala;
  const largo = Math.max(pw, ph);
  const k = largo > ladoMax ? ladoMax / largo : 1;
  return [Math.max(1, Math.round(pw * k)), Math.max(1, Math.round(ph * k))];
}

const r1 = (v: number): number => Math.round(v * 10) / 10;

/** Píxeles del cuadro ↔ puntos globales de una pantalla (`Mapping`). */
export class Mapeo {
  readonly anchoCuadro: number;
  readonly altoCuadro: number;
  readonly pantalla: GeometriaPantalla;

  constructor(anchoCuadro: number, altoCuadro: number, pantalla: GeometriaPantalla) {
    this.anchoCuadro = Math.max(1, Math.trunc(anchoCuadro) || 1);
    this.altoCuadro = Math.max(1, Math.trunc(altoCuadro) || 1);
    this.pantalla = pantalla;
  }

  /** Píxel del cuadro → punto global, recortado al cuadro y al centro del píxel (`to_global`). */
  aGlobal(x: number, y: number): { x: number; y: number } {
    const cx = Math.min(Math.max(x, 0), this.anchoCuadro - 1);
    const cy = Math.min(Math.max(y, 0), this.altoCuadro - 1);
    const p = this.pantalla;
    return {
      x: r1(p.x + ((cx + 0.5) * p.anchoPt) / this.anchoCuadro),
      y: r1(p.y + ((cy + 0.5) * p.altoPt) / this.altoCuadro),
    };
  }

  /** Punto global → píxel del cuadro, o `null` si no está en esta pantalla (`to_shot`). */
  aCuadro(gx: number, gy: number): { x: number; y: number } | null {
    const p = this.pantalla;
    const lx = gx - p.x;
    const ly = gy - p.y;
    if (!(lx >= 0 && lx < p.anchoPt && ly >= 0 && ly < p.altoPt)) return null;
    return { x: Math.trunc((lx * this.anchoCuadro) / p.anchoPt), y: Math.trunc((ly * this.altoCuadro) / p.altoPt) };
  }

  /** Un desplazamiento del cuadro en puntos de la pantalla (`scale_delta`). */
  escalarDelta(dx: number, dy: number): [number, number] {
    return [(dx * this.pantalla.anchoPt) / this.anchoCuadro, (dy * this.pantalla.altoPt) / this.altoCuadro];
  }

  /** Píxel del cuadro → fracción 0-1 de la pantalla (lo que entiende el gesto remoto). */
  aUnidad(x: number, y: number): [number, number] {
    const cx = Math.min(Math.max(x, 0), this.anchoCuadro - 1);
    const cy = Math.min(Math.max(y, 0), this.altoCuadro - 1);
    return [Math.min(1, (cx + 0.5) / this.anchoCuadro), Math.min(1, (cy + 0.5) / this.altoCuadro)];
  }
}

/** Mapeo del cuadro al viewport de StarSeed (píxeles CSS); sin cuadro, el cuadro ES el viewport. */
export function mapeoViewport(
  viewport: { ancho: number; alto: number },
  cuadro?: { ancho: number; alto: number } | null,
): Mapeo {
  const c = cuadro ?? viewport;
  return new Mapeo(c.ancho, c.alto, { id: 0, x: 0, y: 0, anchoPt: viewport.ancho, altoPt: viewport.alto, escala: 1 });
}

/** Mapeo de coordenadas en rejilla 0-1000 (cuando la línea no se pudo convertir a píxeles). */
export function mapeoRejilla(pantalla: GeometriaPantalla): Mapeo {
  return new Mapeo(REJILLA, REJILLA, pantalla);
}

// ── Plan de eventos ───────────────────────────────────────────────────────────

export type TipoEventoSO =
  | "mouse_move"
  | "mouse_down"
  | "mouse_up"
  | "mouse_drag"
  | "key_down"
  | "key_up"
  | "scroll"
  | "unicode"
  | "sleep";

export type Boton = "left" | "right" | "middle";

/** Un evento de entrada del sistema, en puntos globales del destino (`OSEvent`). */
export interface EventoSO {
  tipo: TipoEventoSO;
  x?: number;
  y?: number;
  boton?: Boton;
  /** Número de clic dentro de un doble clic (`click_state`). */
  clic?: number;
  codigo?: number;
  tecla?: string;
  banderas?: number;
  texto?: string;
  /** Líneas de rueda (negativo = hacia abajo, como CGEvent). */
  dx?: number;
  dy?: number;
  ms?: number;
}

/** Texto corto de un evento, igual que `OSEvent.describe` (para registros y pruebas). */
export function describirEvento(e: EventoSO): string {
  const hex = (n: number) => n.toString(16);
  if (e.tipo === "mouse_move" || e.tipo === "mouse_down" || e.tipo === "mouse_up" || e.tipo === "mouse_drag") {
    const extra = e.tipo !== "mouse_move" ? ` ${e.boton ?? "left"}` : "";
    const cs = (e.tipo === "mouse_down" || e.tipo === "mouse_up") && (e.clic ?? 1) > 1 ? ` n=${e.clic}` : "";
    const fl = e.banderas ? ` flags=0x${hex(e.banderas)}` : "";
    const donde = e.x == null || e.y == null ? "cursor" : `${e.x.toFixed(1)},${e.y.toFixed(1)}`;
    return `${e.tipo}(${donde})${extra}${cs}${fl}`;
  }
  if (e.tipo === "key_down" || e.tipo === "key_up") {
    const fl = e.banderas ? ` flags=0x${hex(e.banderas)}` : "";
    return `${e.tipo}(${e.tecla}=0x${(e.codigo ?? 0).toString(16).padStart(2, "0")})${fl}`;
  }
  if (e.tipo === "scroll") return `scroll(${(e.x ?? 0).toFixed(1)},${(e.y ?? 0).toFixed(1)} dx=${e.dx ?? 0} dy=${e.dy ?? 0})`;
  if (e.tipo === "unicode") {
    const t = e.texto ?? "";
    return `unicode(${JSON.stringify(t.slice(0, 40))}${t.length > 40 ? "..." : ""})`;
  }
  if (e.tipo === "sleep") return `sleep(${e.ms ?? 0}ms)`;
  return e.tipo;
}

/** Teclas y botón mantenidos (`HeldState`). Las teclas, en el orden en que se pulsaron. */
export class EstadoSostenido {
  teclas: string[] = [];
  boton: Boton | null = null;

  get modificadores(): string[] {
    return this.teclas.filter((k) => MODIFICADORES.has(k));
  }

  get banderas(): number {
    return banderasDe(this.modificadores);
  }

  get vacio(): boolean {
    return this.teclas.length === 0 && this.boton === null;
  }

  /** «cmd, shift, mouse_left» como en el original. */
  get nombres(): string[] {
    return this.boton ? [...this.teclas, `mouse_${this.boton}`] : [...this.teclas];
  }

  copia(): EstadoSostenido {
    const c = new EstadoSostenido();
    c.teclas = [...this.teclas];
    c.boton = this.boton;
    return c;
  }
}

/** Píxeles por «línea» de rueda en el cuadro que ve el modelo. */
export const PX_POR_LINEA = 40;
/** Trozos de texto por evento (CGEventKeyboardSetUnicodeString admite 20 unidades UTF-16). */
export const TROZO_TEXTO = 20;
/** Pasos de un arrastre. */
export const PASOS_ARRASTRE = 8;

export class SinMapeo extends Error {
  constructor() {
    super("no_frame_mapping");
    this.name = "SinMapeo";
  }
}

/** Trocea en grupos de hasta `n` unidades UTF-16 sin partir un par sustituto (emoji). */
export function trocearUtf16(texto: string, n = TROZO_TEXTO): string[] {
  const fuera: string[] = [];
  let actual = "";
  for (const ch of Array.from(texto)) {
    if (actual.length + ch.length > n) {
      fuera.push(actual);
      actual = "";
    }
    actual += ch;
  }
  if (actual) fuera.push(actual);
  return fuera;
}

const codigo = (k: string): number => CODIGOS_TECLA[k] ?? 0;
const PUNTERO = new Set(["move", "click", "double", "scroll", "drag"]);

/**
 * Traduce una orden a eventos del sistema (`plan_events`). Cambia `sostenido` con hold/release.
 * Las órdenes por elemento (`#N`) no planean eventos: las resuelve el ejecutor con su tabla.
 * Lanza `SinMapeo` si una orden de puntero llega sin mapeo.
 */
export function planificarEventos(o: Orden, mapeo: Mapeo | null, sostenido: EstadoSostenido): EventoSO[] {
  const f = sostenido.banderas;
  if (PUNTERO.has(o.verbo) && !mapeo) throw new SinMapeo();
  switch (o.verbo) {
    case "move": {
      const p = mapeo!.aGlobal(o.args.x, o.args.y);
      if (sostenido.boton) return [{ tipo: "mouse_drag", ...p, boton: sostenido.boton, banderas: f }];
      return [{ tipo: "mouse_move", ...p, banderas: f }];
    }
    case "click":
    case "double": {
      const p = mapeo!.aGlobal(o.args.x, o.args.y);
      const boton: Boton = o.verbo === "click" ? o.args.button : "left";
      const veces = o.verbo === "double" ? 2 : o.args.count;
      const evs: EventoSO[] = [{ tipo: "mouse_move", ...p, banderas: f }];
      for (let n = 1; n <= veces; n++) {
        evs.push({ tipo: "mouse_down", ...p, boton, clic: n, banderas: f });
        evs.push({ tipo: "mouse_up", ...p, boton, clic: n, banderas: f });
      }
      return evs;
    }
    case "drag": {
      const a = mapeo!.aGlobal(o.args.x1, o.args.y1);
      const b = mapeo!.aGlobal(o.args.x2, o.args.y2);
      const evs: EventoSO[] = [
        { tipo: "mouse_move", ...a, banderas: f },
        { tipo: "mouse_down", ...a, boton: "left", clic: 1, banderas: f },
        { tipo: "sleep", ms: 50 },
      ];
      for (let i = 1; i <= PASOS_ARRASTRE; i++) {
        evs.push({
          tipo: "mouse_drag",
          x: a.x + ((b.x - a.x) * i) / PASOS_ARRASTRE,
          y: a.y + ((b.y - a.y) * i) / PASOS_ARRASTRE,
          boton: "left",
          banderas: f,
        });
        evs.push({ tipo: "sleep", ms: 12 });
      }
      evs.push({ tipo: "mouse_up", ...b, boton: "left", clic: 1, banderas: f });
      return evs;
    }
    case "scroll": {
      const p = mapeo!.aGlobal(o.args.x, o.args.y);
      // dy positivo = bajar por la página; en líneas de CGEvent, negativo = hacia abajo.
      let ly = o.args.dy ? -Math.round(o.args.dy / PX_POR_LINEA) : 0;
      let lx = o.args.dx ? -Math.round(o.args.dx / PX_POR_LINEA) : 0;
      if (o.args.dy && ly === 0) ly = o.args.dy > 0 ? -1 : 1;
      if (o.args.dx && lx === 0) lx = o.args.dx > 0 ? -1 : 1;
      return [
        { tipo: "mouse_move", ...p, banderas: f },
        { tipo: "scroll", ...p, dx: lx || 0, dy: ly || 0, banderas: f },
      ];
    }
    case "type":
      return trocearUtf16(o.args.text).map((t) => ({ tipo: "unicode" as const, texto: t, banderas: f }));
    case "press": {
      const mods = o.args.keys.filter((k) => MODIFICADORES.has(k));
      const principales = o.args.keys.filter((k) => !MODIFICADORES.has(k));
      const banderas = f | banderasDe(mods);
      const evs: EventoSO[] = [];
      let acc = f;
      for (const m of mods) {
        acc |= banderasDe([m]);
        evs.push({ tipo: "key_down", codigo: codigo(m), tecla: m, banderas: acc });
      }
      for (const k of principales) {
        evs.push({ tipo: "key_down", codigo: codigo(k), tecla: k, banderas });
        evs.push({ tipo: "key_up", codigo: codigo(k), tecla: k, banderas });
      }
      for (const m of [...mods].reverse()) {
        acc &= ~banderasDe([m]) | f;
        evs.push({ tipo: "key_up", codigo: codigo(m), tecla: m, banderas: acc });
      }
      return evs;
    }
    case "hold": {
      if (o.args.key === "mouse") {
        if (sostenido.boton) return [];
        sostenido.boton = o.args.button ?? "left";
        return [{ tipo: "mouse_down", boton: sostenido.boton, banderas: f }];
      }
      const k = o.args.key;
      if (sostenido.teclas.includes(k)) return [];
      sostenido.teclas.push(k);
      return [{ tipo: "key_down", codigo: codigo(k), tecla: k, banderas: sostenido.banderas }];
    }
    case "release": {
      if (o.args.key === "mouse") {
        if (!sostenido.boton) return [];
        const boton = sostenido.boton;
        sostenido.boton = null;
        return [{ tipo: "mouse_up", boton, banderas: f }];
      }
      const k = o.args.key;
      if (k === "all") return soltarTodo(sostenido);
      if (!sostenido.teclas.includes(k)) return [];
      sostenido.teclas = sostenido.teclas.filter((t) => t !== k);
      return [{ tipo: "key_up", codigo: codigo(k), tecla: k, banderas: sostenido.banderas }];
    }
    case "wait":
      return [{ tipo: "sleep", ms: o.args.ms }];
    default:
      return []; // say, done, note, task, inspect, #N, dibujo: sin entrada del sistema
  }
}

/** Suelta todo lo mantenido (`release_all`); con `en`, arrastra allí antes de soltar el botón. */
export function soltarTodo(sostenido: EstadoSostenido, en?: { x: number; y: number } | null): EventoSO[] {
  const evs: EventoSO[] = [];
  if (sostenido.boton) {
    if (en) evs.push({ tipo: "mouse_drag", x: en.x, y: en.y, boton: sostenido.boton });
    evs.push({ tipo: "mouse_up", boton: sostenido.boton, ...(en ? { x: en.x, y: en.y } : {}) });
    sostenido.boton = null;
  }
  while (sostenido.teclas.length) {
    const k = sostenido.teclas.pop()!;
    evs.push({ tipo: "key_up", codigo: codigo(k), tecla: k, banderas: sostenido.banderas });
  }
  return evs;
}

// ── Órdenes ya vistas ─────────────────────────────────────────────────────────

/**
 * Ids de orden que ya se tomaron en esta sesión: una orden que llega otra vez (sobre reenviado tras
 * reconectar, el mismo lote dos veces) nunca corre dos veces. Acotado: olvida primero las más viejas.
 */
export class OrdenesVistas {
  readonly capacidad: number;
  private ids = new Set<string>();
  private orden: string[] = [];
  repeticiones = 0;

  constructor(capacidad = 512) {
    this.capacidad = Math.max(1, Math.trunc(capacidad));
  }

  /** `true` la primera vez que se ve un id; `false` si se repite. */
  tomar(id: string): boolean {
    if (this.ids.has(id)) {
      this.repeticiones += 1;
      return false;
    }
    this.ids.add(id);
    this.orden.push(id);
    if (this.orden.length > this.capacidad) this.ids.delete(this.orden.shift()!);
    return true;
  }

  reiniciar(): void {
    this.ids.clear();
    this.orden = [];
  }
}

/** Por qué se rechaza una línea `type` de `n` caracteres donde se teclean como mucho `tope` (`type_refusal`). */
export function rechazoPorLargo(n: number, tope: number): string | null {
  if (n <= tope) return null;
  return (
    `type of ${n} characters refused: this computer types at most ${tope} characters in one ` +
    `type line. Nothing was typed. Split the text into type lines of at most ${tope} characters each.`
  );
}
