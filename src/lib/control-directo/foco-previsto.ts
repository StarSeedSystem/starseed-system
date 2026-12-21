/**
 * Foco previsto del turno: dónde cae cada línea según las que van antes en el mismo turno.
 *
 * El modelo escribe un turno entero sobre una sola observación («click en el chat», «escribe»,
 * «Return»). Cada línea se evalúa con el foco, el puntero, las teclas retenidas y la app que dejan
 * las líneas anteriores, no con el foco del principio del turno: tras un clic en un campo de texto el
 * foco pasa a ese campo; tras cualquier otra cosa que mueva el foco, queda desconocido y el siguiente
 * Return, Espacio o texto con espacios pregunta. La observación de la app cuenta hasta que una línea
 * planeada puede haber movido el foco.
 *
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar): `brain/loop.py`
 * (`_plan`, `_focused`, `_hit`, `moves_focus`, `keeps_app`, `TEXT_ROLES`) y `safety/gate.py`
 * (`leaves_field_at`, `FOCUS_KEYS`, `MODIFIER_KEYS`, `CHORD_MODIFIERS`).
 * Puro: sin DOM ni efectos al importar.
 */

import { saleDelCampoEn, TECLAS_MODIFICADORAS } from "./compuerta-combos";
import type { ElementoTabla, Orden } from "./gramatica-tipos";

/** Roles de campo de texto (AX de Freefall, los que da la tabla del DOM y los roles ARIA). */
export const ROLES_TEXTO_PREVISTO: ReadonlySet<string> = new Set([
  "AXTextField",
  "AXTextArea",
  "AXSearchField",
  "AXComboBox",
  "field",
  "combobox",
  "textbox",
  "textarea",
  "searchbox",
  "input",
]);

const TECLAS_FOCO: ReadonlySet<string> = new Set(["return", "space"]);
const MODIFICADORES_ACORDE: ReadonlySet<string> = new Set(["cmd", "control", "option"]);

export function esCampoTexto(el: ElementoTabla | null | undefined): boolean {
  return !!el && typeof el === "object" && ROLES_TEXTO_PREVISTO.has(String(el.role ?? ""));
}

/** Una línea tras la cual el foco del teclado puede estar en otro sitio (`moves_focus`). */
export function mueveFoco(o: Orden): boolean {
  const v = o.verbo;
  if (v === "el_focus" || v === "el_type" || v === "el_press" || v === "click" || v === "double" || v === "drag" || v === "open" || v === "type") return true;
  if (v === "hold" || v === "release") {
    const k = String(o.args.key);
    return k === "all" || !TECLAS_MODIFICADORAS.has(k);
  }
  return v === "press" && !o.args.keys.every((k) => TECLAS_MODIFICADORAS.has(k));
}

function elementoDe(o: Orden): ElementoTabla | null {
  const el = (o.args as { element?: ElementoTabla }).element;
  return el && typeof el === "object" ? el : null;
}

/** Lo que la compuerta necesita de una línea: dónde cae, el foco previsto, las teclas retenidas y la app. */
export interface PlanLinea {
  /** Elementos sobre los que cae (bajo el clic, bajo el puntero al soltar, o con el foco para Return). */
  objetivos: ElementoTabla[];
  /** El foco previsto antes de esta línea; `null` si no se sabe. */
  foco: ElementoTabla | null;
  /** Teclas que dejan retenidas las líneas anteriores del turno. */
  retenidas: string[];
  /** La app que recibe la entrada, o `null` si una línea anterior pudo mandar las teclas a otra. */
  app: string | null;
}

export interface OpcionesFocoPrevisto {
  /** Los elementos de la observación con su rectángulo en píxeles del cuadro. */
  infos?: readonly ElementoTabla[];
  /** El foco que informó la observación (`null`: no se sabe). */
  foco?: ElementoTabla | null;
  puntero?: [number, number] | null;
  app?: string | null;
  /** Un clic nunca cambia de app (dentro de StarSeed OS todo es la misma app). */
  clicsMantienenApp?: boolean;
}

/** El estado previsto de un turno, que avanza en el orden de las líneas (`_plan`). */
export class FocoPrevisto {
  private infos: readonly ElementoTabla[];
  private foco: ElementoTabla | null;
  /** El foco que informó la observación, mientras ninguna línea planeada lo haya podido mover. */
  private informado: ElementoTabla | null;
  private informadoViejo = false;
  private puntero: [number, number] | null;
  private retenidas = new Set<string>();
  private app: string | null;
  private clicsMantienenApp: boolean;

  constructor(op: OpcionesFocoPrevisto = {}) {
    this.infos = op.infos ?? [];
    this.foco = op.foco ?? null;
    this.informado = op.foco ?? null;
    this.puntero = op.puntero ?? null;
    this.app = op.app ?? null;
    this.clicsMantienenApp = op.clicsMantienenApp === true;
  }

  /** El elemento más pequeño de la tabla del turno bajo un punto (`_hit`). */
  bajo(x: number, y: number): ElementoTabla | null {
    let mejor: ElementoTabla | null = null;
    let area = Infinity;
    for (const e of this.infos) {
      const [ex, ey, ew, eh] = [Number(e.x), Number(e.y), Number(e.w), Number(e.h)];
      if (![ex, ey, ew, eh].every(Number.isFinite)) continue;
      if (x >= ex && x < ex + ew && y >= ey && y < ey + eh && ew * eh < area) {
        mejor = e;
        area = ew * eh;
      }
    }
    return mejor;
  }

  /** Lo que pulsarían Espacio o Return: el foco previsto y, si sigue valiendo, el informado (`_focused`). */
  enfocados(): ElementoTabla[] {
    const fuera: ElementoTabla[] = this.foco ? [this.foco] : [];
    if (!this.informadoViejo && this.informado && this.informado !== this.foco) fuera.push(this.informado);
    return fuera;
  }

  /** El foco previsto ahora (sin avanzar). */
  get focoActual(): ElementoTabla | null {
    return this.foco;
  }

  /**
   * Una línea, en el orden del turno: devuelve dónde cae con el estado de antes y avanza el foco, el
   * puntero, las teclas retenidas y la app previstos para la siguiente (`_plan`).
   */
  planificar(o: Orden): PlanLinea {
    const v = o.verbo;
    const a = o.args as Record<string, unknown>;
    const retenidas = [...this.retenidas];
    const app = this.app;
    const focoAntes = this.foco;
    const objetivos: (ElementoTabla | null)[] = [];
    const teclaFoco = (v === "press" && o.args.keys.some((k) => TECLAS_FOCO.has(k))) || (v === "hold" && TECLAS_FOCO.has(String(o.args.key)));
    if ((v === "click" || v === "double") && typeof a.x === "number") objetivos.push(this.bajo(a.x as number, a.y as number));
    else if (v === "drag") objetivos.push(this.bajo(o.args.x2, o.args.y2));
    else if ((v === "hold" || v === "release") && (a.key === "mouse" || (a.key === "all" && this.retenidas.has("mouse"))) && this.puntero) {
      objetivos.push(this.bajo(this.puntero[0], this.puntero[1]));
    } else if (teclaFoco || (v === "type" && /[ \n\r]/.test(o.args.text))) objetivos.push(...this.enfocados());
    const dianas = objetivos.filter((e): e is ElementoTabla => !!e);

    // Estado previsto tras esta línea.
    if ((v === "move" || v === "click" || v === "double" || v === "scroll") && typeof a.x === "number") this.puntero = [a.x as number, a.y as number];
    else if (v === "drag") this.puntero = [o.args.x2, o.args.y2];
    if (v === "hold") this.retenidas.add(String(o.args.key));
    else if (v === "release" && o.args.key === "all") this.retenidas.clear();
    else if (v === "release") this.retenidas.delete(String(o.args.key));
    if (mueveFoco(o)) {
      this.informadoViejo = true;
      if ((v === "el_type" || v === "type") && saleDelCampoEn(o.args.text) >= 0) {
        // Un Tab, Escape u otro carácter de control tecleado puede llevar el foco a donde no se sabe.
        this.foco = null;
      } else if (v === "el_focus" || v === "el_type") {
        this.foco = elementoDe(o);
      } else if (v === "type") {
        // Escribir deja el foco en el campo.
      } else if (v === "el_press" || v === "click" || v === "double" || teclaFoco) {
        // Un campo de texto se queda con el foco al pulsarlo; un botón puede abrir un diálogo cuyo botón
        // por defecto se lo lleve.
        const el = v === "el_press" ? elementoDe(o) : (dianas[0] ?? null);
        this.foco = esCampoTexto(el) ? el : null;
      } else {
        this.foco = null;
      }
    }
    let encima: ElementoTabla | null = null;
    if (v === "click" || v === "double") encima = dianas[0] ?? null;
    else if ((v === "move" || v === "scroll") && typeof a.x === "number") encima = this.bajo(a.x as number, a.y as number);
    if (!this.mantieneApp(o, encima, focoAntes, retenidas)) this.app = null;
    return { objetivos: dianas, foco: focoAntes, retenidas, app };
  }

  /** ¿Seguro que las teclas siguen yendo a la misma app tras esta línea? (`keeps_app`) */
  private mantieneApp(o: Orden, encima: ElementoTabla | null, foco: ElementoTabla | null, retenidas: readonly string[]): boolean {
    if (retenidas.some((k) => MODIFICADORES_ACORDE.has(k))) return false;
    const v = o.verbo;
    const a = o.args as Record<string, unknown>;
    if (v === "move" || v === "scroll") return typeof a.x !== "number" || !!encima || this.clicsMantienenApp;
    if (v === "wait" || v === "say" || v === "note" || v === "point" || v === "inspect" || v === "type" || v === "done" || v === "task") return true;
    if (v === "click" || v === "double" || v === "el_focus" || v === "el_type" || v === "el_press") {
      // Un clic puede traer otra ventana delante (Conducir con captura de pantalla); dentro de StarSeed
      // OS todo es la misma app.
      return this.clicsMantienenApp;
    }
    if (v === "press") return !o.args.keys.some((k) => MODIFICADORES_ACORDE.has(k)) && esCampoTexto(foco);
    return this.clicsMantienenApp && v !== "open";
  }
}
