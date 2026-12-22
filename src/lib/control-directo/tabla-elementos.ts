/**
 * Tabla numerada de elementos del control directo (`#N`): qué se lista, en qué orden, cómo se guarda
 * y cómo se comprueba antes de actuar que el elemento sigue siendo el mismo.
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar):
 * `ElementTable.swift` (ElementSnapshot, ElementCheck, ElementOrdering, ElementTableStore),
 * `ElementContext.swift` (nombre, capas y texto del diálogo, campos seguros) y `elements.py`
 * (líneas del prompt, máximo de 150).
 *
 * La parte pura (fotos, orden, almacén, líneas) sirve para cualquier tabla: DOM de StarSeed hoy,
 * AX/UIA/AT-SPI/Android cuando llegue la puerta nativa (FFS1221-09/10/11). La lectura del DOM usa
 * los mismos criterios de visibilidad que el escáner de Aurora (`visibleEnPantalla`) y nunca lista
 * superficies propias: el orbe, el compañero, el Mausbot ni los paneles del control directo.
 * SSR-safe: nada toca `window`/`document` al importar; fuera del navegador la tabla sale vacía.
 */

import { AURORA_EXCLUDE_SELECTOR, INTERACTIVE_SELECTOR, visibleEnPantalla } from "@/lib/aurora/screen-control/screen-scanner";
import { tablaDeElementos, type ElementoTabla, type TablaElementos } from "./gramatica-tipos";
import { entrecomillar } from "./gramatica-unicode";
import { esCampoSeguro, pareceClave } from "./campo-seguro";

// ── Constantes ────────────────────────────────────────────────────────────────

/** Lo que puede llevar el prompt (el cliente manda como mucho tantos). */
export const MAX_ELEMENTOS = 150;
/** Tablas recientes que se recuerdan: una orden escrita contra una tabla de hace un momento aún resuelve. */
export const CAPACIDAD_ALMACEN = 8;
/** Diferencia de marco (puntos) que se tolera por redondeo. */
export const TOLERANCIA_MARCO = 1;
export const LIMITE_NOMBRE = 120;
export const LIMITE_DIALOGO = 200;
export const LIMITE_VALOR_PROMPT = 60;
export const CAPAS = ["menu", "popover", "sheet", "dialog"] as const;
export type Capa = (typeof CAPAS)[number];

/**
 * Superficies propias de StarSeed que el control directo NUNCA toca ni lista: el orbe de Aurora/
 * Astraura y sus capas (`AURORA_EXCLUDE_SELECTOR`, que ya incluye el Mausbot), el orbe de la guía,
 * el compañero del control directo (FFS1221-13 marca su capa con `data-companero`) y sus paneles
 * (ajustes, confirmación, historial: `data-control-directo`).
 */
export const SELECTOR_SUPERFICIES_PROPIAS = [
  AURORA_EXCLUDE_SELECTOR,
  '[data-guide="orbe"]',
  "[data-companero]",
  "[data-control-directo]",
  "[data-mausbot]",
].join(", ");

/** Lo que se lista además de lo que pulsa Aurora: casillas, interruptores, opciones, campos ricos. */
const SELECTOR_TABLA = [
  INTERACTIVE_SELECTOR,
  '[role="checkbox"]',
  '[role="radio"]',
  '[role="switch"]',
  '[role="option"]',
  '[role="combobox"]',
  '[role="textbox"]',
  '[role="searchbox"]',
  '[role="slider"]',
  '[contenteditable="true"]',
  '[contenteditable=""]',
  "summary",
].join(", ");

// ── Parte pura: fotos, comprobación, orden, almacén ───────────────────────────

/** Lo que se recuerda de un elemento al listarlo y se vuelve a leer justo antes de actuar. */
export interface FotoElemento {
  rol: string;
  /** Título, etiqueta, marcador e identificador: cómo se llama. Su valor no cuenta (escribir no lo vuelve obsoleto). */
  nombre: string;
  /** Marco en puntos del destino (en el DOM, píxeles CSS del viewport): x, y, w, h. */
  marco: [number, number, number, number];
  habilitado: boolean;
  /** Dónde vive: «dom» o el proceso/ventana del sistema. */
  origen: string;
}

/** `null` si `ahora` sigue siendo el elemento listado; si no, por qué (todo se informa como `stale_target`). */
export function cambioElemento(antes: FotoElemento, ahora: FotoElemento | null): string | null {
  if (!ahora) return "element gone";
  if (ahora.origen !== antes.origen) return "element in another process";
  if (ahora.rol !== antes.rol) return "role changed";
  if (ahora.nombre !== antes.nombre) return "label changed";
  for (let i = 0; i < 4; i++) if (Math.abs(ahora.marco[i] - antes.marco[i]) > TOLERANCIA_MARCO) return "frame changed";
  return null;
}

/** Lo que viaja en la tabla (`AXElementInfo`): rectángulo en píxeles del cuadro que ve el modelo. */
export interface InfoElemento extends ElementoTabla {
  role: string;
  x: number;
  y: number;
  w: number;
  h: number;
  n?: number;
  title?: string;
  label?: string;
  placeholder?: string;
  help?: string;
  id?: string;
  value?: string;
  ancestor?: string;
  dialog?: string;
  enabled?: false;
  layer?: Capa;
}

export interface EntradaElemento<Ref> {
  info: InfoElemento;
  accionable: boolean;
  foto: FotoElemento;
  ref: Ref;
}

/**
 * Numera la tabla (`ElementOrdering.numbered`): primero lo que está en un menú, popover, hoja o
 * diálogo abierto; dentro de cada grupo, controles habilitados, luego deshabilitados, luego texto;
 * cada grupo en orden de lectura. Recorta a `limite` y numera desde 1. Devuelve si se cortó algo.
 */
export function numerarElementos<Ref>(items: EntradaElemento<Ref>[], limite = MAX_ELEMENTOS): [EntradaElemento<Ref>[], boolean] {
  const grupo = (e: EntradaElemento<Ref>) => (e.info.layer == null ? 3 : 0) + (e.accionable ? (e.foto.habilitado ? 0 : 1) : 2);
  const ordenados = items
    .map((e, i) => ({ e, i }))
    .sort((a, b) => {
      const ka = [grupo(a.e), Math.floor(a.e.info.y / 8), a.e.info.x, a.i];
      const kb = [grupo(b.e), Math.floor(b.e.info.y / 8), b.e.info.x, b.i];
      for (let k = 0; k < 4; k++) if (ka[k] !== kb[k]) return ka[k] - kb[k];
      return 0;
    })
    .map((x) => x.e);
  const fuera = ordenados.slice(0, Math.max(0, limite)).map((e, i) => {
    const info: InfoElemento = { ...e.info, n: i + 1 };
    if (e.foto.habilitado) delete info.enabled;
    else info.enabled = false;
    return { ...e, info };
  });
  return [fuera, items.length > fuera.length];
}

/** Mismos elementos, mismos nombres, mismos rectángulos: la tabla del cerebro sigue valiendo. */
export function mismaTabla<Ref>(a: EntradaElemento<Ref>[], b: EntradaElemento<Ref>[]): boolean {
  return a.length === b.length && a.every((e, i) => JSON.stringify(e.info) === JSON.stringify(b[i].info));
}

/** Las últimas tablas del cliente (`ElementTableStore`). */
export class AlmacenTablas<Ref> {
  readonly capacidad: number;
  private orden: string[] = [];
  private tablas = new Map<string, Map<number, EntradaElemento<Ref>>>();
  private contador = 0;

  constructor(capacidad = CAPACIDAD_ALMACEN) {
    this.capacidad = Math.max(1, capacidad);
  }

  /** Guarda una tabla numerada; devuelve su id («e1», «e2»…). */
  agregar(entradas: EntradaElemento<Ref>[]): string {
    this.contador += 1;
    const id = `e${this.contador}`;
    const porN = new Map<number, EntradaElemento<Ref>>();
    for (const e of entradas) if (e.info.n != null) porN.set(e.info.n, e);
    this.tablas.set(id, porN);
    this.orden.push(id);
    while (this.orden.length > this.capacidad) this.tablas.delete(this.orden.shift()!);
    return id;
  }

  get ultima(): string | null {
    return this.orden.length ? this.orden[this.orden.length - 1] : null;
  }

  get ids(): readonly string[] {
    return this.orden;
  }

  buscar(tabla: string, n: number): EntradaElemento<Ref> | null {
    return this.tablas.get(tabla)?.get(n) ?? null;
  }

  vaciar(): void {
    this.tablas.clear();
    this.orden = [];
  }
}

/** El nombre por el que se informa un elemento: título, etiqueta, marcador y ayuda (`ElementContext.name`). */
export function nombreDe(titulo: string, etiqueta: string, marcador: string, ayuda: string): string {
  const n = [titulo, etiqueta, marcador, ayuda].find((s) => s.trim() !== "") ?? "";
  return n.slice(0, LIMITE_NOMBRE);
}

/** Título del diálogo y luego sus textos, en una línea, sin repetir y recortado (`dialogText`). */
export function textoDialogo(titulo: string, textos: string[], limite = LIMITE_DIALOGO): string {
  const partes = [titulo, ...textos].map((t) => t.split(/\s+/).filter(Boolean).join(" ")).filter(Boolean);
  const vistos = new Set<string>();
  const unicos = partes.filter((p) => (vistos.has(p) ? false : (vistos.add(p), true)));
  return unicos.join(" ").slice(0, limite);
}

/** Rol sin el prefijo AX y en minúsculas, como lo ve el modelo. */
function rolCorto(role: string): string {
  return (role.startsWith("AX") ? role.slice(2) : role).toLowerCase() || "element";
}

/**
 * Líneas compactas para el prompt (`ElementTable.lines`): `#2 button "Buscar" @734,144`. El punto es
 * el centro en el espacio en que escribe el modelo (píxeles o rejilla 0-1000).
 */
export function lineasTabla(
  infos: InfoElemento[],
  cuadro: { ancho: number; alto: number },
  espacio: "pixels" | "norm1000" = "pixels",
  limite = MAX_ELEMENTOS,
): string[] {
  const fuera: string[] = [];
  for (const el of infos.slice(0, limite)) {
    let cx = el.x + Math.floor(el.w / 2);
    let cy = el.y + Math.floor(el.h / 2);
    if (espacio === "norm1000") {
      cx = Math.round((cx * 1000) / Math.max(1, cuadro.ancho));
      cy = Math.round((cy * 1000) / Math.max(1, cuadro.alto));
    }
    const nombre = nombreDe(el.title ?? "", el.label ?? "", el.placeholder ?? "", el.help ?? "") || (el.id ?? "");
    let linea = `#${el.n} ${rolCorto(el.role)}`;
    if (nombre) linea += " " + entrecomillar(nombre.slice(0, LIMITE_VALOR_PROMPT));
    if (el.value && el.value !== nombre) linea += " = " + entrecomillar(el.value.slice(0, LIMITE_VALOR_PROMPT));
    if (el.enabled === false) linea += " (disabled)";
    if (el.layer) linea += ` (in open ${el.layer})`;
    fuera.push(`${linea} @${cx},${cy}`);
  }
  return fuera;
}

// ── DOM de StarSeed ───────────────────────────────────────────────────────────

/** ¿Es una superficie propia (orbe, compañero, Mausbot, paneles del control directo)? Nunca es objetivo. */
export function esSuperficiePropia(el: Element | null | undefined): boolean {
  if (!el) return false;
  try {
    return !!el.closest(SELECTOR_SUPERFICIES_PROPIAS);
  } catch {
    return true; // sin poder mirarlo, se trata como propio: falla cerrado
  }
}

/**
 * ¿Es un campo de contraseña o de código? Nunca se lee su valor ni se escribe en él, tampoco en modo
 * conducir (`ElementContext.isSecure`; contrato §8). Falla cerrado: si no se puede leer, es secreto.
 */
export function esCampoSecreto(el: Element | null | undefined): boolean {
  if (!el) return false;
  try {
    if (el.closest("[data-secreto], [data-campo-seguro]")) return true;
    const campo = el instanceof HTMLInputElement ? el : el.querySelector?.("input");
    if (campo instanceof HTMLInputElement) {
      const tipo = (campo.getAttribute("type") || "text").toLowerCase();
      if (tipo === "password") return true;
      const ac = (campo.getAttribute("autocomplete") || "").toLowerCase();
      if (/(current-password|new-password|one-time-code|cc-number|cc-csc)/.test(ac)) return true;
    }
    return false;
  } catch {
    return true;
  }
}

function limpio(s: string | null | undefined, max = LIMITE_NOMBRE): string {
  let t = "";
  for (const ch of String(s ?? "")) {
    // Fuera los caracteres de formato (espacio de ancho cero, unidores, marcas de dirección): «Se\u200bnd» se lee «Send».
    if (/\p{Cf}/u.test(ch)) continue;
    t += /\p{Cc}/u.test(ch) ? " " : ch;
  }
  return t.replace(/\s+/g, " ").trim().slice(0, max);
}

/** Rol al estilo de la tabla de Freefall (AXButton, AXTextField…), del DOM. */
export function rolDom(el: Element): string {
  const role = (el.getAttribute("role") || "").toLowerCase();
  if (el instanceof HTMLInputElement) {
    const t = (el.getAttribute("type") || "text").toLowerCase();
    if (t === "password") return "AXSecureTextField";
    if (t === "checkbox") return "AXCheckBox";
    if (t === "radio") return "AXRadioButton";
    if (t === "range") return "AXSlider";
    if (t === "search") return "AXSearchField";
    if (t === "button" || t === "submit" || t === "reset" || t === "image") return "AXButton";
    return "AXTextField";
  }
  if (el instanceof HTMLTextAreaElement) return "AXTextArea";
  if (el instanceof HTMLSelectElement) return "AXPopUpButton";
  const porRol: Record<string, string> = {
    button: "AXButton", link: "AXLink", tab: "AXTab", menuitem: "AXMenuItem", checkbox: "AXCheckBox",
    switch: "AXCheckBox", radio: "AXRadioButton", option: "AXCell", combobox: "AXComboBox", textbox: "AXTextField",
    searchbox: "AXSearchField", slider: "AXSlider",
  };
  if (porRol[role]) return porRol[role];
  if (el instanceof HTMLAnchorElement) return "AXLink";
  if (el.getAttribute("contenteditable") != null && el.getAttribute("contenteditable") !== "false") return "AXTextArea";
  if (el.tagName === "SUMMARY") return "AXDisclosureTriangle";
  return "AXButton";
}

const ROLES_TEXTO = new Set(["AXTextField", "AXTextArea", "AXSearchField", "AXComboBox", "AXSecureTextField"]);

/** ¿Se escribe en él (campo de texto)? */
export function esRolTexto(role: string): boolean {
  return ROLES_TEXTO.has(role);
}

function desactivadoDom(el: Element): boolean {
  try {
    if ((el as HTMLButtonElement).disabled === true) return true;
    if (el.getAttribute("aria-disabled") === "true") return true;
    if (el.closest("fieldset[disabled]")) return true;
  } catch { /* noop */ }
  return false;
}

/** La capa abierta donde está el elemento (menú, popover, diálogo), o null (`ElementContext.layer`). */
export function capaDom(el: Element): { capa: Capa; contenedor: Element } | null {
  try {
    const d = el.closest('[role="dialog"], [role="alertdialog"], dialog[open], [aria-modal="true"]');
    if (d) return { capa: "dialog", contenedor: d };
    const m = el.closest('[role="menu"], [role="menubar"][aria-expanded="true"], [role="listbox"]');
    if (m) return { capa: "menu", contenedor: m };
    const p = el.closest("[popover], [data-popover], [role=\"tooltip\"]");
    if (p) return { capa: "popover", contenedor: p };
  } catch { /* noop */ }
  return null;
}

/** Título y textos de un diálogo (nunca bajo un campo de contraseña), para la compuerta. */
export function textoDialogoDom(d: Element): string {
  let titulo = d.getAttribute("aria-label") || "";
  try {
    const lb = d.getAttribute("aria-labelledby");
    if (!titulo && lb) titulo = lb.split(/\s+/).map((id) => d.ownerDocument?.getElementById(id)?.textContent ?? "").join(" ");
    if (!titulo) titulo = d.querySelector("h1, h2, h3, [role=heading]")?.textContent ?? "";
  } catch { /* noop */ }
  const textos: string[] = [];
  try {
    const nodos = d.querySelectorAll("p, span, div, label, h1, h2, h3, h4, li");
    let vistos = 0;
    for (const n of Array.from(nodos)) {
      if (++vistos > 80) break;
      if (esCampoSecreto(n)) continue;
      const propio = Array.from(n.childNodes)
        .filter((c) => c.nodeType === 3)
        .map((c) => c.textContent ?? "")
        .join(" ");
      if (propio.trim()) textos.push(limpio(propio, LIMITE_DIALOGO));
    }
  } catch { /* noop */ }
  return textoDialogo(limpio(titulo), textos);
}

/** Nombre de un antecesor con nombre propio (para controles sin nombre: icono dentro de «Acciones»), sin salir de `limite`. */
function antecesorConNombre(el: Element, limite: ParentNode): string {
  let p = el.parentElement;
  let saltos = 0;
  while (p && saltos < 6 && limite.contains(p)) {
    const n = p.getAttribute("aria-label") || p.getAttribute("title") || "";
    if (n.trim()) return limpio(n);
    if (p.matches?.('[role="dialog"], dialog, main, body')) return "";
    p = p.parentElement;
    saltos += 1;
  }
  return "";
}

type TextosDom = Pick<InfoElemento, "title" | "label" | "placeholder" | "help" | "id" | "value">;

/** Lo que dice un elemento sin su valor: título, etiqueta, marcador, ayuda, id. */
function textosSinValor(el: Element): TextosDom {
  const out: TextosDom = {};
  const aria = limpio(el.getAttribute("aria-label"));
  let etiqueta = aria;
  if (!etiqueta && (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement)) {
    try {
      const l = el.labels && el.labels.length ? el.labels[0].textContent : "";
      etiqueta = limpio(l);
    } catch { /* noop */ }
  }
  if (etiqueta) out.label = etiqueta;
  const esCampo = el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement;
  if (!esCampo) {
    const t = limpio((el as HTMLElement).innerText || el.textContent);
    if (t) out.title = t;
  } else if (el instanceof HTMLInputElement && ["button", "submit", "reset"].includes((el.type || "").toLowerCase())) {
    const t = limpio(el.value);
    if (t) out.title = t;
  }
  const ph = limpio(el.getAttribute("placeholder"));
  if (ph) out.placeholder = ph;
  const ayuda = limpio(el.getAttribute("title"));
  if (ayuda) out.help = ayuda;
  const id = limpio(el.getAttribute("id"), 64);
  if (id) out.id = id;
  return out;
}

/** El valor crudo de un campo (texto, casilla, lista), o "". */
function valorCrudo(el: Element): string {
  if (el instanceof HTMLInputElement && !["button", "submit", "reset", "checkbox", "radio"].includes((el.type || "").toLowerCase())) return el.value;
  if (el instanceof HTMLTextAreaElement) return el.value;
  if (el instanceof HTMLSelectElement) return el.selectedOptions?.[0]?.text ?? el.value;
  if (el instanceof HTMLInputElement && (el.type === "checkbox" || el.type === "radio")) return el.checked ? "1" : "0";
  return "";
}

/** Lo que la compuerta sabe de un elemento del DOM sin leer su valor (rol, tipo, autocomplete, nombres). */
function infoSinValor(el: Element, textos: TextosDom): ElementoTabla {
  const tipo = el instanceof HTMLInputElement ? (el.getAttribute("type") || "text").toLowerCase() : undefined;
  const auto = el.getAttribute("autocomplete") ?? undefined;
  return { ...textos, role: rolDom(el), ...(tipo ? { type: tipo } : {}), ...(auto ? { autocomplete: auto } : {}) };
}

/**
 * ¿Es secreto este elemento del DOM, para leerlo y para escribir en él? La misma regla que la
 * compuerta (`esCampoSeguro`: rol, tipo, autocomplete y nombres como Contraseña, PIN, Clave o token)
 * más las marcas del DOM (`esCampoSecreto`) y un valor con forma de clave. Falla cerrado.
 */
export function esSecretoDom(el: Element | null | undefined): boolean {
  if (!el) return false;
  if (esCampoSecreto(el)) return true;
  try {
    if (esCampoSeguro(infoSinValor(el, textosSinValor(el)))) return true;
    return pareceClave(limpio(valorCrudo(el), 200));
  } catch {
    return true;
  }
}

/**
 * Lee lo que dice un elemento del DOM, como AX: título (texto visible), etiqueta, marcador, ayuda, id,
 * valor. El valor de un campo secreto (`esSecretoDom`, la regla de la compuerta) nunca se lee.
 */
export function textosDom(el: Element): TextosDom {
  const out = textosSinValor(el);
  if (esCampoSecreto(el) || esCampoSeguro(infoSinValor(el, out))) return out;
  const v = limpio(valorCrudo(el), 200);
  if (v && !pareceClave(v)) out.value = v;
  return out;
}

/** Foto de un elemento del DOM ahora mismo (marco en píxeles CSS del viewport). */
export function fotoDom(el: Element): FotoElemento | null {
  try {
    if (!el.isConnected) return null;
    const r = el.getBoundingClientRect();
    const t = textosDom(el);
    return {
      rol: rolDom(el),
      nombre: nombreDe(t.title ?? "", t.label ?? "", t.placeholder ?? "", t.help ?? "") || (t.id ?? ""),
      marco: [r.left, r.top, r.width, r.height],
      habilitado: !desactivadoDom(el),
      origen: "dom",
    };
  } catch {
    return null;
  }
}

/**
 * La sección que la persona eligió compartir (`data-seccion`), o null si no está en la página. Una pestaña
 * o un botón con esa marca lleva a la sección, no es la sección. Se compara el valor: el nombre guardado
 * nunca entra en un selector.
 */
export function raizDeSeccion(seccion: string | null | undefined): Element | null {
  if (!seccion || typeof document === "undefined") return null;
  return Array.from(document.querySelectorAll("[data-seccion]"))
    .find((el) => el.getAttribute("data-seccion") === seccion && !el.matches(SELECTOR_TABLA) && !esSuperficiePropia(el)) ?? null;
}

/** Texto del diálogo para la tabla; si el diálogo es más grande que la raíz compartida, solo el de la raíz. */
function textoDialogoEn(d: Element, raiz: ParentNode | undefined): string {
  return textoDialogoDom(raiz instanceof Element && !raiz.contains(d) ? raiz : d);
}

/**
 * El elemento con el foco del teclado en el DOM, como lo ve la compuerta (`ElementContext.focused`):
 * `info` es null si el foco está en el cuerpo (desconocido para Return y Espacio). `propia` dice si el
 * foco está en el orbe, el compañero o un panel del control directo, que nunca reciben teclas. Nunca
 * lleva el valor de un campo secreto. Con `raiz`, un foco de fuera de ella no se cuenta (`info` null).
 */
export function focoDom(raiz?: ParentNode): { info: InfoElemento | null; propia: boolean } {
  try {
    if (typeof document === "undefined") return { info: null, propia: false };
    const a = document.activeElement;
    if (!a || a === document.body || a === document.documentElement) return { info: null, propia: false };
    if (esSuperficiePropia(a)) return { info: null, propia: true };
    if (raiz && !raiz.contains(a)) return { info: null, propia: false };
    const r = a.getBoundingClientRect();
    const info: InfoElemento = {
      role: rolDom(a),
      x: Math.round(r.left),
      y: Math.round(r.top),
      w: Math.max(1, Math.round(r.width)),
      h: Math.max(1, Math.round(r.height)),
      ...textosDom(a),
    };
    if (desactivadoDom(a)) info.enabled = false;
    const capa = capaDom(a);
    if (capa) {
      info.layer = capa.capa;
      if (capa.capa === "dialog") {
        const d = textoDialogoEn(capa.contenedor, raiz);
        if (d) info.dialog = d;
      }
    }
    return { info, propia: false };
  } catch {
    return { info: null, propia: false };
  }
}

export interface OpcionesTablaDom {
  /**
   * Dónde buscar (por defecto, `document`). Con una sección, nada de fuera entra en la tabla: ni sus
   * elementos, ni el nombre de un antecesor, ni el texto del diálogo que la contiene.
   */
  raiz?: ParentNode;
  /** Tamaño del viewport (por defecto, `window.innerWidth/innerHeight`). */
  viewport?: { ancho: number; alto: number };
  /** Cuadro que ve el modelo; los rectángulos de la tabla van en sus píxeles (por defecto, el viewport). */
  cuadro?: { ancho: number; alto: number } | null;
  limite?: number;
}

export interface TablaDom {
  entradas: EntradaElemento<HTMLElement>[];
  recortada: boolean;
  /** Tamaño del cuadro en que están los rectángulos de `info`. */
  cuadro: { ancho: number; alto: number };
  viewport: { ancho: number; alto: number };
}

/**
 * Lee la tabla de elementos visibles del DOM de StarSeed (`ax.elements`): numerada desde 1, con las
 * capas abiertas primero, sin superficies propias, con los deshabilitados marcados y sin el valor de
 * ningún campo secreto. Un elemento cuyo centro cae fuera del cuadro no se lista: el modelo no lo ve.
 */
export function leerTablaDom(opciones: OpcionesTablaDom = {}): TablaDom {
  const vacia = (v = { ancho: 1, alto: 1 }): TablaDom => ({ entradas: [], recortada: false, cuadro: opciones.cuadro ?? v, viewport: v });
  if (typeof window === "undefined" || typeof document === "undefined") return vacia();
  const viewport = opciones.viewport ?? { ancho: window.innerWidth || 1, alto: window.innerHeight || 1 };
  const cuadro = opciones.cuadro ?? viewport;
  const kx = cuadro.ancho / Math.max(1, viewport.ancho);
  const ky = cuadro.alto / Math.max(1, viewport.alto);
  const raiz = opciones.raiz ?? document;
  const items: EntradaElemento<HTMLElement>[] = [];
  let nodos: HTMLElement[] = [];
  try {
    nodos = Array.from(raiz.querySelectorAll<HTMLElement>(SELECTOR_TABLA));
  } catch {
    return vacia(viewport);
  }
  const vistos = new Set<HTMLElement>();
  for (const el of nodos) {
    try {
      if (vistos.has(el) || esSuperficiePropia(el)) continue;
      if (el instanceof HTMLInputElement && (el.type || "").toLowerCase() === "hidden") continue;
      // Un clicable dentro de otro ya listado es el mismo control (icono dentro de un botón); los campos sí van.
      const rol = rolDom(el);
      if (!esRolTexto(rol) && items.some((i) => i.ref.contains(el) && !esRolTexto(i.foto.rol))) continue;
      const r = el.getBoundingClientRect();
      if (!visibleEnPantalla(el, r, viewport.ancho, viewport.alto)) continue;
      const info: InfoElemento = {
        role: rol,
        x: Math.round(r.left * kx),
        y: Math.round(r.top * ky),
        w: Math.max(1, Math.round(r.width * kx)),
        h: Math.max(1, Math.round(r.height * ky)),
        ...textosDom(el),
      };
      const cx = info.x + Math.floor(info.w / 2);
      const cy = info.y + Math.floor(info.h / 2);
      if (!(cx >= 0 && cx < cuadro.ancho && cy >= 0 && cy < cuadro.alto)) continue;
      const nombre = nombreDe(info.title ?? "", info.label ?? "", info.placeholder ?? "", info.help ?? "");
      if (!nombre) {
        const ant = antecesorConNombre(el, raiz);
        if (ant) info.ancestor = ant;
      }
      const capa = capaDom(el);
      if (capa) {
        info.layer = capa.capa;
        if (capa.capa === "dialog") {
          const d = textoDialogoEn(capa.contenedor, opciones.raiz);
          if (d) info.dialog = d;
        }
      }
      const habilitado = !desactivadoDom(el);
      if (!habilitado) info.enabled = false;
      items.push({
        info,
        accionable: true,
        foto: { rol, nombre: nombre || (info.id ?? ""), marco: [r.left, r.top, r.width, r.height], habilitado, origen: "dom" },
        ref: el,
      });
      vistos.add(el);
    } catch { /* elemento raro: se salta */ }
  }
  const [entradas, recortada] = numerarElementos(items, opciones.limite ?? MAX_ELEMENTOS);
  return { entradas, recortada, cuadro, viewport };
}

/** La tabla como la espera el parser (`#N`): `get(n)` da el elemento tal como lo ve el modelo. */
export function tablaParaGramatica(entradas: EntradaElemento<unknown>[], id: string | null): TablaElementos {
  const items: Record<number, ElementoTabla> = {};
  for (const e of entradas) if (e.info.n != null) items[e.info.n] = { ...e.info };
  return tablaDeElementos(items, id);
}
