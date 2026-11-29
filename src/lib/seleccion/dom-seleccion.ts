/**
 * Lectura de la selección viva y operaciones de portapapeles (SEL1128). Navegador puro.
 * Un fallo se dice con `false`, no se lanza. El portapapeles usa `navigator.clipboard` y,
 * si el navegador lo niega, `document.execCommand` (la selección sigue intacta porque el
 * menú no roba el foco). El repositorio no tiene puente nativo de portapapeles: las
 * neuronas de escritorio y Android corren en un webview que sí trae `navigator.clipboard`.
 */
import { reemplazar, type ObjetivoEditable } from "@/components/traduccion/reemplazar-seleccion";
import type { CajaRect } from "./acciones-seleccion";

export interface SeleccionViva {
  readonly texto: string;
  readonly caja: CajaRect;
  readonly editable: boolean;
  readonly soloLectura: boolean;
  readonly esClave: boolean;
  /** El campo o la zona editable donde está la selección, si la hay. */
  readonly anfitrion: HTMLElement | null;
}

const TIPOS_TEXTO = ["text", "search", "url", "tel", "email", "password"];
const SELECTOR_EDITABLE =
  '[contenteditable="true"], [contenteditable=""], [contenteditable="plaintext-only"]';
/** Superficies de control donde una pulsación larga ejecuta su propia acción, no un menú de texto. */
const SELECTOR_SIN_MENU =
  '[data-menu-seleccion], [data-trinity-fab], [data-trinity-petal], [data-trinity-curtain], [data-trinity-edge], [data-ss-no-selection], .trinity-fab, .ss-no-selection';

const TOPE_TEXTO = 20000;

function esCampoTexto(el: Element | null): el is HTMLInputElement | HTMLTextAreaElement {
  if (!el) return false;
  if (el.tagName === "TEXTAREA") return true;
  return el.tagName === "INPUT" && TIPOS_TEXTO.includes((el as HTMLInputElement).type);
}

function elementoDe(nodo: Node | null): Element | null {
  if (!nodo) return null;
  return nodo.nodeType === 3 ? nodo.parentElement : (nodo as Element);
}

function cajaDe(r: DOMRect | { top: number; bottom: number; left: number; right: number }): CajaRect {
  return { top: r.top, bottom: r.bottom, left: r.left, right: r.right };
}

/** La selección que importa ahora, o `null` si no hay texto o cae en una superficie de control. */
export function leerSeleccionViva(doc: Document): SeleccionViva | null {
  const activo = doc.activeElement;
  if (esCampoTexto(activo)) {
    const inicio = activo.selectionStart;
    const fin = activo.selectionEnd;
    if (inicio === null || fin === null || fin <= inicio) return null;
    const esClave = activo.tagName === "INPUT" && (activo as HTMLInputElement).type === "password";
    const texto = activo.value.slice(inicio, fin).slice(0, TOPE_TEXTO);
    if (!texto.trim()) return null;
    return {
      texto,
      caja: cajaDe(activo.getBoundingClientRect()),
      editable: !activo.readOnly && !activo.disabled,
      soloLectura: activo.readOnly || activo.disabled,
      esClave,
      anfitrion: activo,
    };
  }
  const sel = doc.getSelection();
  if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return null;
  const texto = sel.toString().slice(0, TOPE_TEXTO);
  if (!texto.trim()) return null;
  const rango = sel.getRangeAt(0);
  const ancla = elementoDe(rango.commonAncestorContainer);
  if (ancla?.closest(SELECTOR_SIN_MENU)) return null;
  const rect = rango.getBoundingClientRect();
  if (rect.width === 0 && rect.height === 0) return null;
  const host = ancla?.closest<HTMLElement>(SELECTOR_EDITABLE) ?? null;
  return {
    texto,
    caja: cajaDe(rect),
    editable: host !== null,
    soloLectura: false,
    esClave: false,
    anfitrion: host,
  };
}

/** ¿La selección sigue en pie? (para cerrar el menú si el usuario la deshizo). */
export function hayTextoSeleccionado(doc: Document): boolean {
  return leerSeleccionViva(doc) !== null;
}

function copiarConExecCommand(doc: Document): boolean {
  try {
    return typeof doc.execCommand === "function" && doc.execCommand("copy");
  } catch {
    return false;
  }
}

/** Copia texto al portapapeles. */
export async function copiarTexto(texto: string, doc: Document = document): Promise<boolean> {
  try {
    const nav = doc.defaultView?.navigator;
    if (nav?.clipboard && typeof nav.clipboard.writeText === "function") {
      await nav.clipboard.writeText(texto);
      return true;
    }
  } catch {
    /* sigue con el respaldo */
  }
  return copiarConExecCommand(doc);
}

function capturaDeCampo(el: HTMLInputElement | HTMLTextAreaElement): ObjetivoEditable | null {
  const inicio = el.selectionStart;
  const fin = el.selectionEnd;
  if (inicio === null || fin === null || fin <= inicio) return null;
  return { elemento: el, inicio, fin, texto: el.value.slice(inicio, fin) };
}

/** Corta: copia y borra lo seleccionado del campo editable. */
export async function cortarSeleccion(sel: SeleccionViva, doc: Document = document): Promise<boolean> {
  if (!sel.editable || sel.esClave) return false;
  const copiado = await copiarTexto(sel.texto, doc);
  if (!copiado) return false;
  try {
    if (typeof doc.execCommand === "function" && doc.execCommand("delete")) return true;
  } catch {
    /* sigue con el respaldo */
  }
  const campo = sel.anfitrion;
  if (campo && esCampoTexto(campo)) {
    const captura = capturaDeCampo(campo);
    return captura ? reemplazar(captura, "") : false;
  }
  return false;
}

/** Inserta texto en el cursor del campo activo conservando el deshacer del navegador. */
export function insertarTexto(texto: string, doc: Document = document): boolean {
  try {
    if (typeof doc.execCommand === "function" && doc.execCommand("insertText", false, texto)) return true;
  } catch {
    /* sigue con el respaldo */
  }
  const activo = doc.activeElement;
  if (esCampoTexto(activo)) {
    const inicio = activo.selectionStart ?? activo.value.length;
    const fin = activo.selectionEnd ?? inicio;
    activo.setRangeText(texto, inicio, fin, "end");
    activo.dispatchEvent(new Event("input", { bubbles: true }));
    return true;
  }
  return false;
}

/** Pega el portapapeles; `false` si el navegador no deja leerlo (el aviso lo da quien llama). */
export async function pegarDesdePortapapeles(doc: Document = document): Promise<boolean> {
  try {
    const nav = doc.defaultView?.navigator;
    if (nav?.clipboard && typeof nav.clipboard.readText === "function") {
      const texto = await nav.clipboard.readText();
      if (texto.length === 0) return false;
      return insertarTexto(texto, doc);
    }
  } catch {
    /* permiso negado: cae al intento nativo */
  }
  try {
    return typeof doc.execCommand === "function" && doc.execCommand("paste");
  } catch {
    return false;
  }
}

/** Selecciona todo el contenido del campo editable o, fuera de uno, el de la zona de lectura. */
export function seleccionarTodoEn(doc: Document, anfitrion: HTMLElement | null): void {
  if (anfitrion && esCampoTexto(anfitrion)) {
    anfitrion.select();
    return;
  }
  const sel = doc.getSelection();
  if (!sel) return;
  const rango = doc.createRange();
  if (anfitrion) {
    rango.selectNodeContents(anfitrion);
  } else {
    const ancla = elementoDe(sel.anchorNode);
    const bloque =
      ancla?.closest<HTMLElement>("article, main, section, [role='dialog'], [data-ventana-escritorio], form") ??
      doc.body;
    rango.selectNodeContents(bloque);
  }
  sel.removeAllRanges();
  sel.addRange(rango);
}
