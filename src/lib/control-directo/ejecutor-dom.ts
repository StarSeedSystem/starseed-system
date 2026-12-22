/**
 * Ejecutor del control directo DENTRO de StarSeed OS: actúa de verdad sobre el DOM.
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar), `Executor.swift`
 * (órdenes por elemento con re-lectura y `stale_target`, `element_disabled`, `off_target_*`, modo
 * guía y ensayo) y `act/events.py` (qué eventos produce cada orden).
 *
 * Donde Freefall usa AX (pulsar, enfocar, insertar texto), aquí se usa el DOM con eventos reales:
 * puntero y ratón (`pointerdown`/`mousedown`/`mouseup`/`click`, `dblclick`, `contextmenu`), rueda
 * y desplazamiento del contenedor que de verdad se mueve, teclado (`keydown`/`keyup`) y escritura
 * por `beforeinput`/`input`/`change` (la misma vía de Aurora, `escribirEnNodo`). Los eventos
 * sintéticos del navegador no tienen acción por defecto para el teclado, así que las pocas que
 * importan (Enter en un formulario, Tab, borrar, espacio y Enter en un botón, cmd/ctrl+A) se emulan
 * y el resultado lo dice (`observado.emulado`).
 *
 * Nunca toca el orbe, el compañero, el Mausbot ni los paneles del control directo, y nunca escribe
 * en un campo de contraseña. SSR-safe: nada toca `window`/`document` al importar.
 */

import { editableDe, escribirEnNodo, goBack, goForward, openApp, goToSection } from "@/lib/aurora/screen-control/screen-actions";
import { highlight as resaltarAurora } from "@/lib/aurora/screen-control/screen-overlay";
import { enlaceInstantaneo, errorDeEnlace, ESQUEMA } from "./gramatica-enlaces";
import { MODIFICADORES } from "./gramatica-teclas";
import type { Orden } from "./gramatica-tipos";
import { AlmacenTablas, cambioElemento, esCampoSecreto, esRolTexto, esSecretoDom, esSuperficiePropia, fotoDom, leerTablaDom, lineasTabla, tablaParaGramatica, type EntradaElemento, type OpcionesTablaDom, type TablaDom } from "./tabla-elementos";
import { EstadoSostenido, Mapeo, mapeoViewport, PASOS_ARRASTRE, type Boton } from "./mapeo";
import type { TablaElementos } from "./gramatica-tipos";
import type { ResultadoTinta, Trazo } from "./tinta";

// ── Tipos compartidos con el orquestador ──────────────────────────────────────

/** Errores del cliente de Freefall (`x-client-errors` del protocolo y `Executor.swift`). */
export type CodigoFreefall =
  | "stale_target"
  | "no_frame_mapping"
  | "no_target_app"
  | "off_target_window"
  | "off_target_element"
  | "element_disabled"
  | "background_focus"
  | "bad_command"
  | "draw_limit"
  | "draw_secure_field"
  | "draw_paused"
  | "target_changed"
  | "ax_focus_failed"
  | "guide_mode"
  | "off_target_app"
  | "open_not_found"
  | "open_scheme_refused"
  | "open_invalid_url";

/**
 * Extensiones de StarSeed (no existen en Freefall): la puerta nativa propia que aún no hay, lo que el
 * canal remoto no sabe expresar, campos seguros, niveles, confirmación, parada y tinta pendiente.
 */
export type CodigoStarSeed =
  | "native_gate_missing"
  | "no_remote_mapping"
  | "remote_failed"
  | "secure_field"
  | "level_denied"
  | "needs_confirmation"
  | "stopped"
  | "input_nack"
  | "ink_unavailable"
  | "type_refused"
  | "open_refused"
  | "no_port";

export type CodigoEjecucion = CodigoFreefall | CodigoStarSeed;

/**
 * Cómo se hizo cada orden. Equivalencias con `x-observed-via` de Freefall: dom-press ≈ ax-press,
 * dom-focus ≈ ax-focus, dom-insert ≈ ax-insert, dom-events/dom-keys/dom-scroll ≈ pid-events,
 * nativo-propio ≈ hid-events; dry-run, noop y overlay son los mismos.
 * ink: tinta del modo guía.
 */
export type Via =
  | "dom-press"
  | "dom-focus"
  | "dom-insert"
  | "dom-events"
  | "dom-keys"
  | "dom-scroll"
  | "dom-read"
  | "clipboard"
  | "ruta"
  | "app"
  | "pestana"
  | "historial"
  | "espera"
  | "overlay"
  | "gesto-remoto"
  | "texto-remoto"
  | "tecla-remota"
  | "ruta-remota"
  | "nativo-propio"
  | "dry-run"
  | "noop"
  | "ink"
  | "none";

/** El `via` en el vocabulario de Freefall (`computer.command.results.observed.via`). */
export function viaFreefall(v: Via): string {
  const mapa: Partial<Record<Via, string>> = {
    "dom-press": "ax-press", "dom-focus": "ax-focus", "dom-insert": "ax-insert", "dom-events": "pid-events",
    "dom-keys": "pid-events", "dom-scroll": "pid-events", "dom-read": "ax-read", "nativo-propio": "hid-events",
    "ink": "ink",
  };
  return mapa[v] ?? v;
}

export interface ResultadoAccion {
  ok: boolean;
  /** El destino pide confirmación a la persona antes de hacerlo (nada salió). */
  requiereConfirmacion?: boolean;
  /** `true` solo si hubo efecto real (o la lectura pedida se hizo). */
  ejecutado: boolean;
  via: Via;
  codigo?: CodigoEjecucion;
  motivo?: string;
  /** Lo comprobado después de actuar (valor del campo, scroll antes/después, objetivo…). Nunca un secreto. */
  observado?: Record<string, string>;
  /** Punto (px CSS del viewport) adonde vuela el Mausbot. */
  cursor?: { x: number; y: number };
  /** Rectángulo real del objetivo (px CSS del viewport). */
  rect?: { x: number; y: number; width: number; height: number };
}

export type PoliticaEnlaces = "abrir" | "pedir" | "nunca";

/** A qué se abre: ruta de StarSeed, app de StarSeed, enlace web o borrador de correo (`OPEN_KINDS`). */
export type TipoAbrir = "seccion" | "app" | "url" | "draft";

export interface PuertoTinta {
  /** Aplica una orden de tinta (circle, box, arrow, etc.) y devuelve el resultado. */
  aplicar: (o: Orden) => ResultadoTinta | Promise<ResultadoTinta>;
}

export interface PuertosDom {
  /** Elemento bajo un punto del viewport (por defecto, `document.elementFromPoint`). */
  elementoEn?: (x: number, y: number) => Element | null;
  /** Anuncia al Mausbot adónde va (solo en modo conducir). */
  anunciar?: (a: { tipo: "click" | "type" | "scroll" | "hover"; rect: { x: number; y: number; width: number; height: number }; etiqueta: string }) => void;
  /** Abre una ruta, app, enlace o borrador (por defecto: acciones de Aurora y `window.open`). */
  abrir?: (tipo: TipoAbrir, destino: string) => Promise<{ ok: boolean; motivo?: string }>;
  /** Anota en el historial del portapapeles del dock (por defecto, `portapapelesOS`). */
  portapapeles?: (texto: string) => Promise<boolean> | boolean;
  /** Espera real (por defecto, `setTimeout`). */
  dormir?: (ms: number) => Promise<void>;
  /** Resalta un elemento (por defecto, el marco ámbar de Aurora). */
  resaltar?: (el: HTMLElement) => void;
  /** Puerto opcional de tinta para el modo guía: si existe, los verbos de tinta lo usan y devuelven via="ink". */
  tinta?: PuertoTinta;
}

export interface ContextoDom {
  /** Cuadro (píxeles) en que escribe el modelo; sin él, el cuadro es el viewport. */
  cuadro?: { ancho: number; alto: number } | null;
  /** Solo comprobar y planear (modo ensayo): nada se envía. */
  ensayo?: boolean;
  /** Modo de la compuerta: ensayo, guia, fondo, conducir. */
  modo?: "ensayo" | "guia" | "fondo" | "conducir";
  /** Conducir mueve el Mausbot; fondo actúa sin mover el puntero. */
  moverCursor?: boolean;
  politicaEnlaces?: PoliticaEnlaces;
  /** La persona aceptó esta línea (p. ej. abrir un enlace externo con la política «pedir»). */
  confirmado?: boolean;
}

// ── Utilidades del DOM ────────────────────────────────────────────────────────

type RectV = { x: number; y: number; width: number; height: number };

function hayDom(): boolean {
  return typeof window !== "undefined" && typeof document !== "undefined";
}

function rectDe(el: Element): RectV {
  try {
    const r = el.getBoundingClientRect();
    return { x: r.left, y: r.top, width: r.width, height: r.height };
  } catch {
    return { x: 0, y: 0, width: 0, height: 0 };
  }
}

function centro(r: RectV): { x: number; y: number } {
  return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
}

function describir(el: Element): string {
  const tag = el.tagName.toLowerCase();
  const id = el.id ? `#${el.id}` : "";
  const nombre = (el.getAttribute("aria-label") || (el.textContent ?? "")).replace(/\s+/g, " ").trim().slice(0, 40);
  return nombre ? `${tag}${id} «${nombre}»` : `${tag}${id}`;
}

const ACCIONABLE = 'button, a[href], input, select, textarea, summary, [role="button"], [role="link"], [role="tab"], [role="menuitem"], [role="checkbox"], [role="switch"], [role="option"]';

function desactivado(el: Element): boolean {
  try {
    const a = el.closest(ACCIONABLE) ?? el;
    return (a as HTMLButtonElement).disabled === true || a.getAttribute("aria-disabled") === "true" || !!a.closest("fieldset[disabled]");
  } catch {
    return false;
  }
}

const NUM_BOTON: Record<Boton, number> = { left: 0, middle: 1, right: 2 };
const BITS_BOTON: Record<Boton, number> = { left: 1, middle: 4, right: 2 };

function modificadoresDe(teclas: readonly string[]): { shiftKey: boolean; ctrlKey: boolean; altKey: boolean; metaKey: boolean } {
  const t = new Set(teclas);
  return {
    shiftKey: t.has("shift") || t.has("rightshift"),
    ctrlKey: t.has("control") || t.has("rightcontrol"),
    altKey: t.has("option") || t.has("rightoption"),
    metaKey: t.has("cmd") || t.has("rightcmd"),
  };
}

function eventoRaton(tipo: string, x: number, y: number, extra: MouseEventInit): MouseEvent {
  const init: MouseEventInit = { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, ...extra };
  if (tipo.startsWith("pointer") && typeof PointerEvent === "function") {
    return new PointerEvent(tipo, { ...init, pointerId: 1, pointerType: "mouse", isPrimary: true });
  }
  return new MouseEvent(tipo.startsWith("pointer") ? tipo.replace("pointer", "mouse") : tipo, init);
}

/** Nombre de tecla del DOM (`KeyboardEvent.key`) y su `code`, desde el nombre canónico de la gramática. */
export function teclaDom(k: string, shift = false): { key: string; code: string } {
  const nombres: Record<string, [string, string]> = {
    return: ["Enter", "Enter"], tab: ["Tab", "Tab"], space: [" ", "Space"], delete: ["Backspace", "Backspace"],
    forwarddelete: ["Delete", "Delete"], escape: ["Escape", "Escape"], left: ["ArrowLeft", "ArrowLeft"],
    right: ["ArrowRight", "ArrowRight"], up: ["ArrowUp", "ArrowUp"], down: ["ArrowDown", "ArrowDown"],
    home: ["Home", "Home"], end: ["End", "End"], pageup: ["PageUp", "PageUp"], pagedown: ["PageDown", "PageDown"],
    help: ["Help", "Help"], capslock: ["CapsLock", "CapsLock"], volumeup: ["AudioVolumeUp", "AudioVolumeUp"],
    volumedown: ["AudioVolumeDown", "AudioVolumeDown"], mute: ["AudioVolumeMute", "AudioVolumeMute"],
    cmd: ["Meta", "MetaLeft"], rightcmd: ["Meta", "MetaRight"], shift: ["Shift", "ShiftLeft"], rightshift: ["Shift", "ShiftRight"],
    option: ["Alt", "AltLeft"], rightoption: ["Alt", "AltRight"], control: ["Control", "ControlLeft"],
    rightcontrol: ["Control", "ControlRight"], fn: ["Fn", "Fn"],
  };
  if (nombres[k]) return { key: nombres[k][0], code: nombres[k][1] };
  if (/^f\d{1,2}$/.test(k)) return { key: k.toUpperCase(), code: k.toUpperCase() };
  if (/^[a-z]$/.test(k)) return { key: shift ? k.toUpperCase() : k, code: `Key${k.toUpperCase()}` };
  if (/^\d$/.test(k)) return { key: k, code: `Digit${k}` };
  const punt: Record<string, string> = {
    "=": "Equal", "+": "Equal", "-": "Minus", "]": "BracketRight", "[": "BracketLeft", "'": "Quote", ";": "Semicolon",
    "\\": "Backslash", ",": "Comma", "/": "Slash", ".": "Period", "`": "Backquote",
  };
  return { key: k, code: punt[k] ?? k };
}

function esEditable(el: Element | null): el is HTMLElement {
  if (!el) return false;
  if (el instanceof HTMLTextAreaElement) return !el.readOnly && !el.disabled;
  if (el instanceof HTMLInputElement) {
    const t = (el.type || "text").toLowerCase();
    return !["button", "submit", "reset", "checkbox", "radio", "range", "color", "file", "image", "hidden"].includes(t) && !el.readOnly && !el.disabled;
  }
  const ce = el.getAttribute("contenteditable");
  return ce === "" || ce === "true";
}

function enfocables(doc: Document): HTMLElement[] {
  const sel = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"]), [contenteditable="true"]';
  return Array.from(doc.querySelectorAll<HTMLElement>(sel)).filter((e) => !esSuperficiePropia(e));
}

/** Borra en un campo como Retroceso/Suprimir (selección o un carácter). Devuelve si cambió. */
function borrarEnCampo(el: HTMLInputElement | HTMLTextAreaElement, haciaAtras: boolean): boolean {
  const v = el.value ?? "";
  let ini = v.length;
  let fin = v.length;
  try {
    if (el.selectionStart != null && el.selectionEnd != null) {
      ini = el.selectionStart;
      fin = el.selectionEnd;
    }
  } catch { /* sin selección */ }
  if (ini === fin) {
    if (haciaAtras) ini = Math.max(0, ini - 1);
    else fin = Math.min(v.length, fin + 1);
  }
  if (ini === fin) return false;
  const nuevo = v.slice(0, ini) + v.slice(fin);
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const desc = Object.getOwnPropertyDescriptor(proto, "value");
  if (desc?.set) desc.set.call(el, nuevo);
  else el.value = nuevo;
  try { el.setSelectionRange(ini, ini); } catch { /* noop */ }
  try {
    el.dispatchEvent(typeof InputEvent === "function"
      ? new InputEvent("input", { bubbles: true, inputType: haciaAtras ? "deleteContentBackward" : "deleteContentForward" })
      : new Event("input", { bubbles: true }));
  } catch { /* noop */ }
  return true;
}

/** Contenedor que de verdad se desplaza en esa dirección, desde el elemento hacia arriba; null = documento. */
function contenedorDesplazable(desde: Element | null, vertical: boolean): HTMLElement | null {
  let n: Element | null = desde;
  let saltos = 0;
  while (n && n !== document.body && n !== document.documentElement && saltos < 40) {
    try {
      const st = window.getComputedStyle(n);
      const ov = vertical ? st.overflowY : st.overflowX;
      const he = n as HTMLElement;
      const sobra = vertical ? he.scrollHeight - he.clientHeight : he.scrollWidth - he.clientWidth;
      if ((ov === "auto" || ov === "scroll" || ov === "overlay") && sobra > 0) return he;
    } catch { /* noop */ }
    n = n.parentElement;
    saltos += 1;
  }
  return null;
}

async function abrirPorDefecto(tipo: TipoAbrir, destino: string): Promise<{ ok: boolean; motivo?: string }> {
  if (tipo === "seccion") {
    const r = await goToSection(destino);
    return { ok: r.ok, motivo: r.message };
  }
  if (tipo === "app") {
    const r = await openApp(destino);
    return { ok: r.ok && r.data?.ruta != null, motivo: r.message };
  }
  try {
    const w = window.open(destino, "_blank");
    if (!w) return { ok: false, motivo: "el navegador bloqueó la pestaña nueva" };
    try { w.opener = null; } catch { /* noop */ }
    return { ok: true };
  } catch {
    return { ok: false, motivo: "no se pudo abrir la pestaña" };
  }
}

async function portapapelesPorDefecto(texto: string): Promise<boolean> {
  let anotado = false;
  try {
    const { portapapelesOS } = await import("@/lib/portapapeles/historial-portapapeles");
    anotado = portapapelesOS.anotar(texto);
  } catch { /* noop */ }
  try {
    await navigator.clipboard?.writeText?.(texto);
  } catch { /* el navegador puede negarlo sin gesto de la persona */ }
  return anotado;
}

const RUTA_STARSEED = /^\/[a-z0-9_\-/]{0,120}$/;

/** Clasifica el destino de `open` (`OPEN_KINDS` adaptado a StarSeed). */
export function tipoDeAbrir(nombre: string): { tipo: TipoAbrir; destino: string } | { codigo: CodigoEjecucion; motivo: string } {
  const t = nombre.trim();
  const err = errorDeEnlace(t);
  if (err) return { codigo: err.startsWith("open_scheme_refused") ? "open_scheme_refused" : "open_invalid_url", motivo: err };
  if (ESQUEMA.test(t)) return { tipo: t.toLowerCase().startsWith("mailto:") ? "draft" : "url", destino: t };
  const enlace = t.startsWith("/") ? null : enlaceInstantaneo(t);
  if (enlace) return { tipo: "url", destino: enlace };
  if (t.startsWith("/")) {
    if (!RUTA_STARSEED.test(t) || t.includes("//") || t.includes("..")) return { codigo: "open_not_found", motivo: "esa ruta no es de StarSeed" };
    return { tipo: "seccion", destino: t };
  }
  if (/^~|^[A-Za-z]:\\/.test(t)) return { codigo: "open_not_found", motivo: "dentro de StarSeed no hay carpetas del sistema; ábrela en la neurona" };
  return { tipo: "app", destino: t };
}

// ── Ejecutor ──────────────────────────────────────────────────────────────────

const VERBOS_TINTA = new Set(["box", "highlight", "circle", "ellipse", "line", "arrow", "stroke", "step", "label", "card", "text", "pen", "marker", "erase", "answer", "clear"]);
const VERBOS_TINTA_ELEMENTO = new Set(["el_box", "el_highlight", "el_circle", "el_ellipse", "el_arrow", "el_step", "el_label", "el_card", "el_answer"]);

/** Tabla publicada para el planificador: id, entradas, líneas del prompt y la tabla del parser. */
export interface TablaPublicada {
  id: string;
  dom: TablaDom;
  lineas: string[];
  gramatica: TablaElementos;
}

/**
 * Las tablas del DOM de esta pestaña: una por cliente, como en Freefall. Compartida para que una tabla
 * publicada por la observación o la sesión se resuelva en cualquier ejecutor de la misma pestaña.
 */
export const ALMACEN_DOM = new AlmacenTablas<HTMLElement>();

export class EjecutorDom {
  readonly tablas: AlmacenTablas<HTMLElement>;
  readonly sostenido = new EstadoSostenido();
  /** Último punto (viewport) donde fue el puntero, y dónde bajó el botón mantenido. */
  ultimoPunto: { x: number; y: number } | null = null;
  private puertos: PuertosDom;

  constructor(puertos: PuertosDom = {}, tablas: AlmacenTablas<HTMLElement> = ALMACEN_DOM) {
    this.puertos = puertos;
    this.tablas = tablas;
  }

  /** Lee la tabla del DOM, la guarda y la devuelve lista para el prompt y el parser (`ax.elements`). */
  publicarTabla(opciones: OpcionesTablaDom = {}): TablaPublicada {
    const dom = leerTablaDom(opciones);
    const id = this.tablas.agregar(dom.entradas);
    return { id, dom, lineas: lineasTabla(dom.entradas.map((e) => e.info), dom.cuadro), gramatica: tablaParaGramatica(dom.entradas, id) };
  }

  private elementoEn(x: number, y: number): Element | null {
    if (this.puertos.elementoEn) return this.puertos.elementoEn(x, y);
    try {
      if (typeof document.elementFromPoint === "function") return document.elementFromPoint(x, y);
    } catch { /* noop */ }
    // Sin elementFromPoint (jsdom, algunos webviews): el elemento más pequeño de la última tabla que contiene el punto.
    const id = this.tablas.ultima;
    let mejor: Element | null = null;
    let area = Infinity;
    if (id) {
      for (let n = 1; n <= 150; n++) {
        const e = this.tablas.buscar(id, n);
        if (!e) break;
        const r = rectDe(e.ref);
        if (x >= r.x && x < r.x + r.width && y >= r.y && y < r.y + r.height && r.width * r.height < area) {
          mejor = e.ref;
          area = r.width * r.height;
        }
      }
    }
    return mejor;
  }

  private anunciar(ctx: ContextoDom, tipo: "click" | "type" | "scroll" | "hover", rect: RectV, etiqueta: string): void {
    if (ctx.moverCursor === false || !this.puertos.anunciar) return;
    try {
      this.puertos.anunciar({ tipo, rect, etiqueta });
    } catch { /* el Mausbot nunca tumba una orden */ }
  }

  private resaltar(el: HTMLElement): void {
    try {
      (this.puertos.resaltar ?? resaltarAurora)(el);
    } catch { /* noop */ }
  }

  private mapeo(ctx: ContextoDom): Mapeo {
    return mapeoViewport({ ancho: window.innerWidth || 1, alto: window.innerHeight || 1 }, ctx.cuadro ?? null);
  }

  /** Ejecuta una orden sobre el DOM de StarSeed. Nunca lanza. */
  async ejecutar(o: Orden, ctx: ContextoDom = {}): Promise<ResultadoAccion> {
    if (!hayDom()) return { ok: false, ejecutado: false, via: "none", codigo: "no_target_app", motivo: "fuera del navegador no hay DOM de StarSeed" };
    try {
      return await this.ejecutarSinCaptura(o, ctx);
    } catch (e) {
      this.soltarTodo();
      return { ok: false, ejecutado: false, via: "none", codigo: "bad_command", motivo: e instanceof Error ? e.message : "error del ejecutor" };
    }
  }

  private async ejecutarSinCaptura(o: Orden, ctx: ContextoDom): Promise<ResultadoAccion> {
    const esTinta = VERBOS_TINTA.has(o.verbo) || VERBOS_TINTA_ELEMENTO.has(o.verbo);
    const esMutanteNoTinta = ["click", "double", "drag", "scroll", "type", "press", "hold", "release"].includes(o.verbo);
    const esGuia = ctx.modo === "guia";

    // En modo guía, los verbos mutantes que no son de tinta se rechazan con el mensaje de Freefall
    if (esGuia && esMutanteNoTinta) {
      return { ok: false, ejecutado: false, via: "none", codigo: "guide_mode", motivo: "guide_mode: Guide never acts; point, circle or say instead" };
    }

    // Verbos de tinta: si hay puerto de tinta, lo usamos
    if (esTinta) {
      if (this.puertos.tinta) {
        if (ctx.ensayo) return { ok: true, ejecutado: false, via: "dry-run" };
        try {
          const resultado = await this.puertos.tinta.aplicar(o);
          if (resultado.ok === true) {
            return { ok: true, ejecutado: true, via: "ink", observado: resultado.trazo ? { trazo: resultado.trazo.id } : {}, ...(resultado.quitados?.length ? { quitados: resultado.quitados.map((t) => t.id) } : {}) };
          }
          return { ok: false, ejecutado: false, via: "ink", codigo: resultado.codigo, motivo: resultado.motivo };
        } catch (e) {
          return { ok: false, ejecutado: false, via: "ink", codigo: "bad_command", motivo: e instanceof Error ? e.message : "error en el puerto de tinta" };
        }
      }
      // Sin puerto de tinta: ink_unavailable honesto
      return { ok: false, ejecutado: false, via: "none", codigo: "ink_unavailable", motivo: "la tinta del modo guía todavía no está en StarSeed (FFS1221-14): nada se dibujó" };
    }

    switch (o.verbo) {
      case "el_press":
      case "el_focus":
      case "el_type":
      case "el_point":
        return this.porElemento(o, ctx);
      case "click":
      case "double":
        return this.clic(o.args.x, o.args.y, o.verbo === "double" ? "left" : o.args.button, o.verbo === "double" ? 2 : o.args.count, ctx);
      case "move":
        return this.mover(o.args.x, o.args.y, ctx);
      case "drag":
        return this.arrastrar(o.args.x1, o.args.y1, o.args.x2, o.args.y2, ctx);
      case "scroll":
        return this.desplazar(o.args.x, o.args.y, o.args.dx, o.args.dy, ctx);
      case "type":
        return this.escribir(o.args.text, ctx);
      case "press":
        return this.pulsarTeclas(o.args.keys, ctx);
      case "hold":
      case "release":
        return this.sostener(o.verbo, o.args.key, o.args.button ?? "left", ctx);
      case "wait":
        if (ctx.ensayo) return { ok: true, ejecutado: false, via: "dry-run" };
        await (this.puertos.dormir ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms))))(o.args.ms);
        return { ok: true, ejecutado: true, via: "espera", observado: { ms: String(o.args.ms) } };
      case "open":
        return this.abrir(o.args.text, ctx);
      case "inspect":
      case "copy":
        return this.leerRegion(o.verbo, o.args.x, o.args.y, o.args.w, o.args.h, ctx);
      case "point_at":
        return this.senalar(o.args.x, o.args.y, o.args.label, ctx);
      case "say":
      case "done":
      case "note":
      case "task":
      case "point":
        return { ok: true, ejecutado: false, via: "noop", motivo: "sin entrada de pantalla: lo atiende la sesión" };
      default:
        return { ok: false, ejecutado: false, via: "none", codigo: "bad_command", motivo: `bad_command: ${o.verbo} no se ejecuta dentro del OS` };
    }
  }

  // ── #N ──────────────────────────────────────────────────────────────────────

  private async porElemento(o: Extract<Orden, { verbo: "el_press" | "el_focus" | "el_type" | "el_point" }>, ctx: ContextoDom): Promise<ResultadoAccion> {
    const fallo = (codigo: CodigoEjecucion, motivo: string, detalle?: string): ResultadoAccion => ({
      ok: false, ejecutado: false, via: "none", codigo, motivo, ...(detalle ? { observado: { detail: detalle } } : {}),
    });
    const tabla = o.args.table ?? this.tablas.ultima;
    if (!tabla) return fallo("bad_command", "bad_command: element commands need an element table");
    const entrada: EntradaElemento<HTMLElement> | null = this.tablas.buscar(tabla, o.args.el);
    if (!entrada) return fallo("stale_target", `la tabla ${tabla} ya no tiene el elemento #${o.args.el}`, "element gone");
    const el = entrada.ref;
    if (esSuperficiePropia(el)) return fallo("off_target_element", "ese elemento es del orbe, el compañero o un panel del control directo");
    const ahora = fotoDom(el);
    const cambio = cambioElemento(entrada.foto, ahora);
    if (cambio || !ahora) return fallo("stale_target", `#${o.args.el} cambió desde la tabla (${cambio ?? "element gone"}): vuelve a mirar`, cambio ?? "element gone");
    const rect = { x: ahora.marco[0], y: ahora.marco[1], width: ahora.marco[2], height: ahora.marco[3] };
    const c = centro(rect);
    const etiqueta = ahora.nombre || ahora.rol;
    if (o.verbo === "el_point") {
      this.resaltar(el);
      this.anunciar({ ...ctx, moverCursor: true }, "hover", rect, o.args.label || etiqueta);
      return { ok: true, ejecutado: true, via: "overlay", cursor: c, rect, observado: { rol: ahora.rol, nombre: etiqueta } };
    }
    if (o.verbo !== "el_focus" && !ahora.habilitado) return fallo("element_disabled", `#${o.args.el} está deshabilitado ahora mismo`);
    if (o.verbo === "el_type" && (esSecretoDom(el) || ahora.rol === "AXSecureTextField")) {
      return fallo("secure_field", "es un campo de contraseña o de código: nunca se escribe en él");
    }
    if (ctx.ensayo) return { ok: true, ejecutado: false, via: "dry-run", cursor: c, rect, observado: { rol: ahora.rol, nombre: etiqueta } };

    const enfocar = (): boolean => {
      const campo = editableDe(el) ?? el;
      try { campo.focus({ preventScroll: true }); } catch { /* noop */ }
      return document.activeElement === campo;
    };
    const obs = { rol: ahora.rol, nombre: etiqueta };
    if (o.verbo === "el_focus") {
      this.anunciar(ctx, "hover", rect, etiqueta);
      if (enfocar()) return { ok: true, ejecutado: true, via: "dom-focus", cursor: c, rect, observado: obs };
      // Sin foco: pulsar en el centro (el camino de píxeles) como Freefall.
      const r = this.secuenciaClic(el, c.x, c.y, "left", 1);
      return { ok: true, ejecutado: true, via: "dom-press", cursor: c, rect, observado: { ...obs, ...r } };
    }
    if (o.verbo === "el_press") {
      this.anunciar(ctx, "click", rect, etiqueta);
      if (esRolTexto(ahora.rol) && enfocar()) return { ok: true, ejecutado: true, via: "dom-focus", cursor: c, rect, observado: obs };
      this.resaltar(el);
      const r = this.secuenciaClic(el, c.x, c.y, "left", 1);
      return { ok: true, ejecutado: true, via: "dom-press", cursor: c, rect, observado: { ...obs, ...r } };
    }
    // el_type
    const campo = editableDe(el);
    if (!campo || !(campo instanceof HTMLSelectElement || esEditable(campo))) {
      return fallo("off_target_element", `#${o.args.el} no es un campo donde se pueda escribir`);
    }
    if (esSecretoDom(campo)) return fallo("secure_field", "es un campo de contraseña o de código: nunca se escribe en él");
    this.anunciar(ctx, "type", rect, etiqueta);
    this.resaltar(campo);
    const w = escribirEnNodo(campo, o.args.text, "insertar");
    if (!w.ok) return fallo("ax_focus_failed", `no se pudo escribir en #${o.args.el}: ${w.motivo ?? "el campo no aceptó el texto"}`);
    return { ok: true, ejecutado: true, via: "dom-insert", cursor: c, rect, observado: { ...obs, valor: (w.valor ?? "").slice(0, 200) } };
  }

  // ── Puntero ─────────────────────────────────────────────────────────────────

  /** Objetivo bajo un píxel del cuadro: punto en el viewport y elemento, o el error de Freefall. */
  private objetivo(x: number, y: number, ctx: ContextoDom): { p: { x: number; y: number }; el: Element } | ResultadoAccion {
    const p = this.mapeo(ctx).aGlobal(x, y);
    const el = this.elementoEn(p.x, p.y);
    if (!el) return { ok: false, ejecutado: false, via: "none", codigo: "off_target_window", motivo: "off_target_window: ese punto no cae sobre nada de StarSeed; apunta dentro de una parte visible" };
    if (esSuperficiePropia(el)) {
      return { ok: false, ejecutado: false, via: "none", codigo: "off_target_window", motivo: "off_target_window: ese punto es del orbe, el compañero o un panel del control directo, que nunca son objetivo" };
    }
    return { p, el };
  }

  /** La secuencia real de un clic (o doble, o derecho) sobre un elemento en un punto del viewport. */
  private secuenciaClic(el: Element, x: number, y: number, boton: Boton, veces: number): Record<string, string> {
    const mods = modificadoresDe(this.sostenido.teclas);
    const b = NUM_BOTON[boton];
    const bits = BITS_BOTON[boton];
    el.dispatchEvent(eventoRaton("pointermove", x, y, { ...mods, buttons: 0 }));
    el.dispatchEvent(eventoRaton("mousemove", x, y, { ...mods, buttons: 0 }));
    let aceptados = 0;
    for (let n = 1; n <= veces; n++) {
      el.dispatchEvent(eventoRaton("pointerdown", x, y, { ...mods, button: b, buttons: bits, detail: n }));
      const bajo = el.dispatchEvent(eventoRaton("mousedown", x, y, { ...mods, button: b, buttons: bits, detail: n }));
      if (bajo && boton === "left" && n === 1) {
        const enfocable = (el.closest('input, textarea, select, button, a[href], [tabindex], [contenteditable="true"]') as HTMLElement | null);
        try { enfocable?.focus({ preventScroll: true }); } catch { /* noop */ }
      }
      el.dispatchEvent(eventoRaton("pointerup", x, y, { ...mods, button: b, buttons: 0, detail: n }));
      el.dispatchEvent(eventoRaton("mouseup", x, y, { ...mods, button: b, buttons: 0, detail: n }));
      if (boton === "left") {
        if (el.dispatchEvent(eventoRaton("click", x, y, { ...mods, button: 0, buttons: 0, detail: n }))) aceptados += 1;
      } else if (boton === "middle") {
        el.dispatchEvent(eventoRaton("auxclick", x, y, { ...mods, button: 1, buttons: 0, detail: n }));
      }
    }
    if (boton === "left" && veces >= 2) el.dispatchEvent(eventoRaton("dblclick", x, y, { ...mods, button: 0, buttons: 0, detail: 2 }));
    if (boton === "right") el.dispatchEvent(eventoRaton("contextmenu", x, y, { ...mods, button: 2, buttons: 0, detail: 1 }));
    this.ultimoPunto = { x, y };
    return { objetivo: describir(el), boton, veces: String(veces), ...(boton === "left" ? { clicsAceptados: String(aceptados) } : {}) };
  }

  private clic(x: number, y: number, boton: Boton, veces: number, ctx: ContextoDom): ResultadoAccion {
    const t = this.objetivo(x, y, ctx);
    if ("ok" in t) return t;
    if (desactivado(t.el)) return { ok: false, ejecutado: false, via: "none", codigo: "element_disabled", motivo: `${describir(t.el)} está deshabilitado ahora mismo` };
    const rect = rectDe(t.el);
    if (ctx.ensayo) return { ok: true, ejecutado: false, via: "dry-run", cursor: t.p, rect, observado: { objetivo: describir(t.el) } };
    this.anunciar(ctx, "click", rect, describir(t.el));
    const obs = this.secuenciaClic(t.el, t.p.x, t.p.y, boton, veces);
    return { ok: true, ejecutado: true, via: "dom-events", cursor: t.p, rect, observado: obs };
  }

  private mover(x: number, y: number, ctx: ContextoDom): ResultadoAccion {
    const t = this.objetivo(x, y, ctx);
    if ("ok" in t) return t;
    const rect = rectDe(t.el);
    if (ctx.ensayo) return { ok: true, ejecutado: false, via: "dry-run", cursor: t.p, rect };
    const mods = modificadoresDe(this.sostenido.teclas);
    const boton = this.sostenido.boton;
    const buttons = boton ? BITS_BOTON[boton] : 0;
    this.anunciar(ctx, "hover", rect, describir(t.el));
    t.el.dispatchEvent(eventoRaton("pointermove", t.p.x, t.p.y, { ...mods, buttons }));
    t.el.dispatchEvent(eventoRaton("mousemove", t.p.x, t.p.y, { ...mods, buttons }));
    t.el.dispatchEvent(eventoRaton("mouseover", t.p.x, t.p.y, { ...mods, buttons }));
    this.ultimoPunto = t.p;
    return { ok: true, ejecutado: true, via: "dom-events", cursor: t.p, rect, observado: { objetivo: describir(t.el), arrastre: boton ? "1" : "0" } };
  }

  private arrastrar(x1: number, y1: number, x2: number, y2: number, ctx: ContextoDom): ResultadoAccion {
    const a = this.objetivo(x1, y1, ctx);
    if ("ok" in a) return a;
    const m = this.mapeo(ctx);
    const b = m.aGlobal(x2, y2);
    const rect = rectDe(a.el);
    if (ctx.ensayo) return { ok: true, ejecutado: false, via: "dry-run", cursor: b, rect };
    this.anunciar(ctx, "click", rect, describir(a.el));
    const mods = modificadoresDe(this.sostenido.teclas);
    a.el.dispatchEvent(eventoRaton("pointerdown", a.p.x, a.p.y, { ...mods, button: 0, buttons: 1 }));
    a.el.dispatchEvent(eventoRaton("mousedown", a.p.x, a.p.y, { ...mods, button: 0, buttons: 1 }));
    let ultimo: Element = a.el;
    for (let i = 1; i <= PASOS_ARRASTRE; i++) {
      const px = a.p.x + ((b.x - a.p.x) * i) / PASOS_ARRASTRE;
      const py = a.p.y + ((b.y - a.p.y) * i) / PASOS_ARRASTRE;
      const bajo = this.elementoEn(px, py);
      ultimo = bajo && !esSuperficiePropia(bajo) ? bajo : ultimo;
      // Como el puntero capturado: los movimientos van al origen y burbujean desde donde está el puntero.
      a.el.dispatchEvent(eventoRaton("pointermove", px, py, { ...mods, buttons: 1 }));
      ultimo.dispatchEvent(eventoRaton("mousemove", px, py, { ...mods, buttons: 1 }));
    }
    ultimo.dispatchEvent(eventoRaton("pointerup", b.x, b.y, { ...mods, button: 0, buttons: 0 }));
    ultimo.dispatchEvent(eventoRaton("mouseup", b.x, b.y, { ...mods, button: 0, buttons: 0 }));
    this.ultimoPunto = b;
    return { ok: true, ejecutado: true, via: "dom-events", cursor: b, rect, observado: { desde: describir(a.el), hasta: describir(ultimo) } };
  }

  private desplazar(x: number, y: number, dx: number, dy: number, ctx: ContextoDom): ResultadoAccion {
    const t = this.objetivo(x, y, ctx);
    if ("ok" in t) return t;
    const [sdx, sdy] = this.mapeo(ctx).escalarDelta(dx, dy);
    const cont = contenedorDesplazable(t.el, sdy !== 0) ?? contenedorDesplazable(t.el, false);
    const objetivo = cont ?? ((document.scrollingElement as HTMLElement | null) ?? document.documentElement);
    const rect = rectDe(cont ?? t.el);
    if (ctx.ensayo) return { ok: true, ejecutado: false, via: "dry-run", cursor: t.p, rect };
    this.anunciar(ctx, "scroll", rect, describir(cont ?? t.el));
    const rueda = typeof WheelEvent === "function"
      ? new WheelEvent("wheel", { bubbles: true, cancelable: true, clientX: t.p.x, clientY: t.p.y, deltaX: sdx, deltaY: sdy, deltaMode: 0 })
      : new Event("wheel", { bubbles: true, cancelable: true });
    const libre = t.el.dispatchEvent(rueda);
    const antes = { top: objetivo.scrollTop, left: objetivo.scrollLeft };
    if (libre) {
      const sb = (objetivo as unknown as { scrollBy?: (o: ScrollToOptions) => void }).scrollBy;
      if (typeof sb === "function") sb.call(objetivo, { top: sdy, left: sdx, behavior: "instant" as ScrollBehavior });
      else {
        objetivo.scrollTop = antes.top + sdy;
        objetivo.scrollLeft = antes.left + sdx;
      }
      try { objetivo.dispatchEvent(new Event("scroll", { bubbles: false })); } catch { /* noop */ }
    }
    this.ultimoPunto = t.p;
    const despues = { top: objetivo.scrollTop, left: objetivo.scrollLeft };
    const movido = despues.top - antes.top !== 0 || despues.left - antes.left !== 0;
    return {
      ok: true,
      ejecutado: movido || !libre,
      via: "dom-scroll",
      cursor: t.p,
      rect,
      observado: {
        contenedor: cont ? describir(cont) : "documento",
        antes: `${Math.round(antes.left)},${Math.round(antes.top)}`,
        despues: `${Math.round(despues.left)},${Math.round(despues.top)}`,
        ...(libre ? {} : { manejadoPorPagina: "1" }),
        ...(movido || !libre ? {} : { nota: "ya estaba en el borde: no se movió" }),
      },
    };
  }

  // ── Teclado ─────────────────────────────────────────────────────────────────

  /** Adónde va el teclado: el elemento con foco, o el cuerpo. Nunca una superficie propia. */
  private focoTeclado(): Element | ResultadoAccion {
    const a = document.activeElement ?? document.body;
    if (esSuperficiePropia(a)) return { ok: false, ejecutado: false, via: "none", codigo: "off_target_element", motivo: "el foco está en el orbe, el compañero o un panel del control directo: no se teclea ahí" };
    return a;
  }

  private escribir(texto: string, ctx: ContextoDom): ResultadoAccion {
    const f = this.focoTeclado();
    if (!(f instanceof Element)) return f;
    if (esSecretoDom(f)) return { ok: false, ejecutado: false, via: "none", codigo: "secure_field", motivo: "el foco está en un campo de contraseña o de código: nunca se escribe en él" };
    if (!esEditable(f)) {
      return { ok: false, ejecutado: false, via: "none", codigo: "off_target_element", motivo: "ningún campo de texto tiene el foco: nada se escribió (usa type #N o pulsa antes el campo)" };
    }
    const rect = rectDe(f);
    if (ctx.ensayo) return { ok: true, ejecutado: false, via: "dry-run", rect };
    this.anunciar(ctx, "type", rect, describir(f));
    const w = escribirEnNodo(f, texto, "insertar");
    if (!w.ok) return { ok: false, ejecutado: false, via: "none", codigo: "ax_focus_failed", motivo: w.motivo ?? "el campo no aceptó el texto" };
    return { ok: true, ejecutado: true, via: "dom-insert", rect, cursor: centro(rect), observado: { objetivo: describir(f), valor: (w.valor ?? "").slice(0, 200) } };
  }

  private teclaEvento(destino: Element, tipo: "keydown" | "keyup", k: string, activas: readonly string[]): boolean {
    const mods = modificadoresDe(activas);
    const { key, code } = teclaDom(k, mods.shiftKey);
    return destino.dispatchEvent(new KeyboardEvent(tipo, { bubbles: true, cancelable: true, composed: true, key, code, ...mods }));
  }

  /** La acción por defecto que el navegador no hace con eventos sintéticos; devuelve qué se emuló. */
  private accionPorDefecto(destino: Element, k: string, activas: readonly string[]): string | null {
    const mods = modificadoresDe(activas);
    const atajo = mods.metaKey || mods.ctrlKey;
    if (atajo && k === "a" && (destino instanceof HTMLInputElement || destino instanceof HTMLTextAreaElement)) {
      try { destino.select(); return "seleccionar-todo"; } catch { return null; }
    }
    if (atajo || mods.altKey) return null;
    if (k === "tab") {
      const lista = enfocables(destino.ownerDocument ?? document);
      if (!lista.length) return null;
      const i = lista.indexOf(destino as HTMLElement);
      const sig = mods.shiftKey ? (i <= 0 ? lista.length - 1 : i - 1) : (i + 1) % lista.length;
      try { lista[sig].focus(); return mods.shiftKey ? "foco-anterior" : "foco-siguiente"; } catch { return null; }
    }
    if ((k === "delete" || k === "forwarddelete") && (destino instanceof HTMLInputElement || destino instanceof HTMLTextAreaElement) && esEditable(destino) && !esSecretoDom(destino)) {
      return borrarEnCampo(destino, k === "delete") ? (k === "delete" ? "retroceso" : "suprimir") : null;
    }
    if (k === "return") {
      if (destino instanceof HTMLTextAreaElement && esEditable(destino)) return escribirEnNodo(destino, "\n").ok ? "salto-de-linea" : null;
      if (destino instanceof HTMLInputElement && destino.form && esEditable(destino)) {
        try { destino.form.requestSubmit(); return "enviar-formulario"; } catch { return null; }
      }
      if (destino instanceof HTMLButtonElement || destino instanceof HTMLAnchorElement || destino.getAttribute("role") === "button") {
        (destino as HTMLElement).click();
        return "activar";
      }
      return null;
    }
    if (k === "space" && (destino instanceof HTMLButtonElement || (destino instanceof HTMLInputElement && ["checkbox", "radio", "button", "submit"].includes(destino.type)) || destino.getAttribute("role") === "button")) {
      (destino as HTMLElement).click();
      return "activar";
    }
    const caracter = teclaDom(k, mods.shiftKey).key;
    if (caracter.length === 1 && esEditable(destino) && !esSecretoDom(destino)) {
      return escribirEnNodo(destino, caracter).ok ? "caracter" : null;
    }
    return null;
  }

  private pulsarTeclas(teclas: string[], ctx: ContextoDom): ResultadoAccion {
    const f = this.focoTeclado();
    if (!(f instanceof Element)) return f;
    if (ctx.ensayo) return { ok: true, ejecutado: false, via: "dry-run" };
    const sostenidas = this.sostenido.teclas;
    const mods = teclas.filter((k) => MODIFICADORES.has(k));
    const principales = teclas.filter((k) => !MODIFICADORES.has(k));
    const activas = [...sostenidas];
    for (const m of mods) {
      activas.push(m);
      this.teclaEvento(f, "keydown", m, activas);
    }
    const emulado: string[] = [];
    let destino: Element = f;
    for (const k of principales) {
      const libre = this.teclaEvento(destino, "keydown", k, activas);
      if (libre) {
        const hecho = this.accionPorDefecto(destino, k, activas);
        if (hecho) emulado.push(hecho);
      }
      this.teclaEvento(destino, "keyup", k, activas);
      destino = document.activeElement ?? destino;
    }
    for (const m of [...mods].reverse()) {
      activas.splice(activas.lastIndexOf(m), 1);
      this.teclaEvento(f, "keyup", m, [...activas, m]);
    }
    return {
      ok: true,
      ejecutado: true,
      via: "dom-keys",
      observado: { objetivo: describir(f), teclas: teclas.join("+"), ...(emulado.length ? { emulado: emulado.join(",") } : { emulado: "solo-eventos" }) },
    };
  }

  private sostener(verbo: "hold" | "release", key: string, boton: Boton, ctx: ContextoDom): ResultadoAccion {
    if (ctx.ensayo) return { ok: true, ejecutado: false, via: "dry-run" };
    if (key === "all" && verbo === "release") {
      const soltadas = this.soltarTodo();
      return { ok: true, ejecutado: soltadas.length > 0, via: soltadas.length ? "dom-events" : "noop", observado: { soltadas: soltadas.join(",") || "nada" } };
    }
    if (key === "mouse") {
      const p = this.ultimoPunto ?? { x: (window.innerWidth || 1) / 2, y: (window.innerHeight || 1) / 2 };
      const el = this.elementoEn(p.x, p.y) ?? document.body;
      if (esSuperficiePropia(el)) return { ok: false, ejecutado: false, via: "none", codigo: "off_target_window", motivo: "el puntero está sobre una superficie propia" };
      if (verbo === "hold") {
        if (this.sostenido.boton) return { ok: true, ejecutado: false, via: "noop", motivo: "el botón ya estaba mantenido" };
        this.sostenido.boton = boton;
        el.dispatchEvent(eventoRaton("pointerdown", p.x, p.y, { button: NUM_BOTON[boton], buttons: BITS_BOTON[boton] }));
        el.dispatchEvent(eventoRaton("mousedown", p.x, p.y, { button: NUM_BOTON[boton], buttons: BITS_BOTON[boton] }));
      } else {
        if (!this.sostenido.boton) return { ok: true, ejecutado: false, via: "noop", motivo: "no había botón mantenido" };
        const b = this.sostenido.boton;
        this.sostenido.boton = null;
        el.dispatchEvent(eventoRaton("pointerup", p.x, p.y, { button: NUM_BOTON[b], buttons: 0 }));
        el.dispatchEvent(eventoRaton("mouseup", p.x, p.y, { button: NUM_BOTON[b], buttons: 0 }));
      }
      return { ok: true, ejecutado: true, via: "dom-events", cursor: p, observado: { boton, sostenido: this.sostenido.nombres.join(",") || "nada" } };
    }
    const f = this.focoTeclado();
    if (!(f instanceof Element)) return f;
    if (verbo === "hold") {
      if (this.sostenido.teclas.includes(key)) return { ok: true, ejecutado: false, via: "noop", motivo: "la tecla ya estaba mantenida" };
      this.sostenido.teclas.push(key);
      this.teclaEvento(f, "keydown", key, this.sostenido.teclas);
    } else {
      if (!this.sostenido.teclas.includes(key)) return { ok: true, ejecutado: false, via: "noop", motivo: "esa tecla no estaba mantenida" };
      this.sostenido.teclas = this.sostenido.teclas.filter((t) => t !== key);
      this.teclaEvento(f, "keyup", key, this.sostenido.teclas);
    }
    return { ok: true, ejecutado: true, via: "dom-keys", observado: { tecla: key, sostenido: this.sostenido.nombres.join(",") || "nada" } };
  }

  /** Suelta todas las teclas y el botón mantenidos (`releaseAll`): al parar, al fallar, al cerrar. */
  soltarTodo(): string[] {
    const soltadas = this.sostenido.nombres;
    if (!hayDom()) {
      this.sostenido.teclas = [];
      this.sostenido.boton = null;
      return soltadas;
    }
    try {
      if (this.sostenido.boton) {
        const p = this.ultimoPunto ?? { x: 0, y: 0 };
        const el = this.elementoEn(p.x, p.y) ?? document.body;
        el.dispatchEvent(eventoRaton("mouseup", p.x, p.y, { button: NUM_BOTON[this.sostenido.boton], buttons: 0 }));
        this.sostenido.boton = null;
      }
      const f = document.activeElement ?? document.body;
      while (this.sostenido.teclas.length) {
        const k = this.sostenido.teclas.pop()!;
        this.teclaEvento(f, "keyup", k, this.sostenido.teclas);
      }
    } catch {
      this.sostenido.teclas = [];
      this.sostenido.boton = null;
    }
    return soltadas;
  }

  // ── Abrir, leer, señalar ────────────────────────────────────────────────────

  private async abrir(nombre: string, ctx: ContextoDom): Promise<ResultadoAccion> {
    const t = tipoDeAbrir(nombre);
    if ("codigo" in t) return { ok: false, ejecutado: false, via: "none", codigo: t.codigo, motivo: t.motivo };
    const externo = t.tipo === "url" || t.tipo === "draft";
    const politica = ctx.politicaEnlaces ?? "abrir";
    if (externo && politica === "nunca") return { ok: false, ejecutado: false, via: "none", codigo: "open_refused", motivo: "los enlaces externos están desactivados en el control directo" };
    if (externo && politica === "pedir" && !ctx.confirmado && !ctx.ensayo) {
      // Pide de verdad: la sesión pregunta a la persona y, si acepta, la línea vuelve con `confirmado`.
      return { ok: true, ejecutado: false, via: "none", codigo: "needs_confirmation", requiereConfirmacion: true, motivo: `abrir ${t.destino} fuera de StarSeed necesita tu confirmación`, observado: { open: t.tipo } };
    }
    if (ctx.ensayo) return { ok: true, ejecutado: false, via: "dry-run", observado: { open: t.tipo } };
    const r = await (this.puertos.abrir ?? abrirPorDefecto)(t.tipo, t.destino);
    const via: Via = t.tipo === "seccion" ? "ruta" : t.tipo === "app" ? "app" : "pestana";
    if (!r.ok) return { ok: false, ejecutado: false, via: "none", codigo: t.tipo === "app" ? "open_not_found" : "open_refused", motivo: r.motivo ?? "no se pudo abrir", observado: { open: t.tipo } };
    return { ok: true, ejecutado: true, via, observado: { open: t.tipo, destino: t.destino.slice(0, 200) } };
  }

  private textoDeRegion(r: RectV): string {
    const partes: string[] = [];
    const vistos = new Set<string>();
    const nodos = Array.from(document.body.querySelectorAll<HTMLElement>("*"));
    for (const n of nodos) {
      if (partes.join(" ").length > 2000) break;
      if (esSuperficiePropia(n) || n instanceof HTMLScriptElement || n instanceof HTMLStyleElement) continue;
      const er = rectDe(n);
      if (er.width <= 0 || er.height <= 0) continue;
      const cx = er.x + er.width / 2;
      const cy = er.y + er.height / 2;
      if (!(cx >= r.x && cx <= r.x + r.width && cy >= r.y && cy <= r.y + r.height)) continue;
      let t = "";
      if (n instanceof HTMLInputElement || n instanceof HTMLTextAreaElement) {
        // La misma regla que la tabla y la compuerta (`esSecretoDom`).
        if (esSecretoDom(n)) {
          t = "[campo seguro]";
        } else t = n.value || n.placeholder || "";
      } else {
        t = Array.from(n.childNodes).filter((c) => c.nodeType === 3).map((c) => c.textContent ?? "").join(" ");
      }
      t = t.replace(/\s+/g, " ").trim();
      if (t && !vistos.has(t)) {
        vistos.add(t);
        partes.push(t);
      }
    }
    return partes.join(" ").slice(0, 2000);
  }

  private async leerRegion(verbo: "inspect" | "copy", x: number, y: number, w: number, h: number, ctx: ContextoDom): Promise<ResultadoAccion> {
    const m = this.mapeo(ctx);
    const p = m.aGlobal(x, y);
    const [vw, vh] = m.escalarDelta(w, h);
    const rect = { x: p.x, y: p.y, width: vw, height: vh };
    const texto = this.textoDeRegion(rect);
    if (verbo === "inspect") {
      return { ok: true, ejecutado: true, via: "dom-read", rect, observado: { texto: texto || "(sin texto en esa región)" } };
    }
    if (!texto) return { ok: false, ejecutado: false, via: "none", codigo: "off_target_window", motivo: "no hay texto que copiar en esa región", rect };
    if (ctx.ensayo) return { ok: true, ejecutado: false, via: "dry-run", rect };
    const anotado = await (this.puertos.portapapeles ?? portapapelesPorDefecto)(texto);
    return {
      ok: true,
      ejecutado: true,
      via: "clipboard",
      rect,
      observado: { copied: "text", historial: anotado ? "1" : "0", nota: "copia como texto; la imagen de la región llega con la captura (FFS1221-08)" },
    };
  }

  private senalar(x: number, y: number, etiqueta: string, ctx: ContextoDom): ResultadoAccion {
    const p = this.mapeo(ctx).aGlobal(x, y);
    const el = this.elementoEn(p.x, p.y);
    const rect = el && !esSuperficiePropia(el) ? rectDe(el) : { x: p.x, y: p.y, width: 1, height: 1 };
    if (el instanceof HTMLElement && !esSuperficiePropia(el)) this.resaltar(el);
    this.anunciar({ ...ctx, moverCursor: true }, "hover", rect, etiqueta || "aquí");
    return { ok: true, ejecutado: true, via: "overlay", cursor: p, rect };
  }

  /** Atrás/adelante del historial (dock del reflejo cuando la sesión no trae funciones del dock). */
  historial(accion: "atras" | "adelante"): ResultadoAccion {
    const r = accion === "atras" ? goBack() : goForward();
    return r.ok ? { ok: true, ejecutado: true, via: "historial" } : { ok: false, ejecutado: false, via: "none", codigo: "no_target_app", motivo: r.message };
  }
}

/** Publica la tabla del DOM de esta pestaña en el almacén compartido (para el prompt y el parser). */
export function publicarTablaDom(opciones: OpcionesTablaDom = {}): TablaPublicada {
  return new EjecutorDom().publicarTabla(opciones);
}
