/**
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar)
 *
 * Herramientas de diagnóstico para el panel "Revisar control directo":
 * - Ver tabla de elementos (líneas #N de la página actual)
 * - Probar una orden en ensayo (campo + resultado con veredicto)
 * - Leer lo que hay bajo un punto (inspect en DOM)
 */

import type { TablaDom, EntradaElemento, InfoElemento } from "./tabla-elementos";
import type { ResultadoSesion, LineaPlan } from "./sesion";
import { crearControlDirecto } from "./crear-control";
import { leerTablaDom } from "./tabla-elementos";

export interface ElementoTablaVisible {
  n: number;
  role: string;
  title?: string;
  label?: string;
  placeholder?: string;
  help?: string;
  id?: string;
  value?: string;
  x: number;
  y: number;
  w: number;
  h: number;
  enabled?: false;
  layer?: "menu" | "popover" | "sheet" | "dialog";
}

/**
 * Obtiene la tabla de elementos visibles como líneas #N para el panel de diagnóstico.
 * No incluye valores de campos seguros (contraseñas, tokens, etc.).
 */
export async function obtenerTablaElementos(): Promise<ElementoTablaVisible[]> {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return [];
  }

  const tabla: TablaDom = leerTablaDom();

  return tabla.entradas.map((entrada) => ({
    n: entrada.info.n!,
    role: entrada.info.role,
    title: entrada.info.title,
    label: entrada.info.label,
    placeholder: entrada.info.placeholder,
    help: entrada.info.help,
    id: entrada.info.id,
    // No incluimos value si es un campo secreto
    ...(entrada.info.value !== undefined && !esCampoSecretoPorInfo(entrada.info)
      ? { value: entrada.info.value }
      : {}),
    x: entrada.info.x,
    y: entrada.info.y,
    w: entrada.info.w,
    h: entrada.info.h,
    enabled: entrada.info.enabled,
    layer: entrada.info.layer,
  }));
}

function esCampoSecretoPorInfo(info: InfoElemento): boolean {
  if (info.role === "AXSecureTextField") return true;
  if (info.autocomplete && /(current-password|new-password|one-time-code|cc-number|cc-csc)/.test(info.autocomplete)) {
    return true;
  }
  const nombre = (info.title ?? "") + (info.label ?? "") + (info.placeholder ?? "") + (info.help ?? "");
  if (/contraseña|password|pin|clave|token|secret/i.test(nombre)) return true;
  return false;
}

export interface VeredictoPrueba {
  veredicto: LineaPlan["veredicto"];
  linea: string;
  objetivo: { x: number; y: number; width: number; height: number } | null;
  ejecutada: boolean;
  motivo?: string;
}

/**
 * Prueba una orden en modo ensayo (dry-run): devuelve el veredicto sin ejecutar nada.
 * Usa `crearControlDirecto({ modo: "ensayo" })` para que no actúe sobre el DOM.
 */
export async function probarOrdenEnEnsayo(orden: string): Promise<VeredictoPrueba> {
  const control = crearControlDirecto({
    modo: "ensayo",
    destino: "os",
    nivelDestino: "proponer",
  });

  const resultado: ResultadoSesion = await control.ejecutar(orden);

  const primeraLinea = resultado.plan[0];
  if (!primeraLinea) {
    return {
      veredicto: "rechazada",
      linea: orden,
      objetivo: null,
      ejecutada: false,
      motivo: "Sin líneas en el plan",
    };
  }

  return {
    veredicto: primeraLinea.veredicto,
    linea: primeraLinea.linea,
    objetivo: primeraLinea.objetivo
      ? { x: primeraLinea.objetivo.x, y: primeraLinea.objetivo.y, width: primeraLinea.objetivo.width, height: primeraLinea.objetivo.height }
      : null,
    ejecutada: primeraLinea.ejecutada,
    motivo: primeraLinea.motivo,
  };
}

export interface InfoBajoPunto {
  role: string;
  title?: string;
  label?: string;
  placeholder?: string;
  help?: string;
  id?: string;
  x: number;
  y: number;
  width: number;
  height: number;
  texto: string;
  esSecreto: boolean;
}

/**
 * Lee lo que hay bajo un punto (x, y) en el DOM actual.
 * Devuelve la información del elemento sin su valor si es un campo secreto.
 */
export function leerBajoPunto(x: number, y: number): InfoBajoPunto | null {
  if (typeof document === "undefined") return null;

  const el = document.elementFromPoint(x, y);
  if (!el) return null;

  // No leer superficies propias (orbe, compañero, paneles)
  if (esSuperficiePropiaDiagnostico(el)) {
    return {
      role: "superficie-propia",
      x,
      y,
      width: 0,
      height: 0,
      texto: "Superficie propia del control directo (no accionable)",
      esSecreto: false,
    };
  }

  const r = el.getBoundingClientRect();
  const role = rolDomDiagnostico(el);
  const textos = textosDomDiagnostico(el);
  const esSecreto = esSecretoDomDiagnostico(el, textos);

  const partes: string[] = [];
  if (textos.title) partes.push(textos.title);
  if (textos.label) partes.push(textos.label);
  if (textos.placeholder) partes.push(textos.placeholder);
  if (textos.help) partes.push(textos.help);
  if (textos.id) partes.push(`#${textos.id}`);
  const texto = partes.length > 0 ? partes.join(" · ") : `Elemento ${role} en (${Math.round(x)}, ${Math.round(y)})`;

  return {
    role,
    title: textos.title,
    label: textos.label,
    placeholder: textos.placeholder,
    help: textos.help,
    id: textos.id,
    x: r.left,
    y: r.top,
    width: r.width,
    height: r.height,
    texto,
    esSecreto,
  };
}

// Copia local de funciones necesarias para no depender del DOM en tests
function esSuperficiePropiaDiagnostico(el: Element): boolean {
  try {
    const selectoresPropios = [
      "[data-aurora-orbe]",
      "[data-companero]",
      "[data-control-directo]",
      "[data-mausbot]",
      '[data-guide="orbe"]',
    ].join(", ");
    return !!el.closest(selectoresPropios);
  } catch {
    return true;
  }
}

function rolDomDiagnostico(el: Element): string {
  const role = (el.getAttribute("role") || "").toLowerCase();
  if (el instanceof HTMLInputElement) {
    const t = (el.getAttribute("type") || "text").toLowerCase();
    if (t === "password") return "AXSecureTextField";
    if (t === "checkbox") return "AXCheckBox";
    if (t === "radio") return "AXRadioButton";
    if (t === "range") return "AXSlider";
    if (t === "search") return "AXSearchField";
    if (["button", "submit", "reset", "image"].includes(t)) return "AXButton";
    return "AXTextField";
  }
  if (el instanceof HTMLTextAreaElement) return "AXTextArea";
  if (el instanceof HTMLSelectElement) return "AXPopUpButton";
  const porRol: Record<string, string> = {
    button: "AXButton", link: "AXLink", tab: "AXTab", menuitem: "AXMenuItem",
    checkbox: "AXCheckBox", switch: "AXCheckBox", radio: "AXRadioButton",
    option: "AXCell", combobox: "AXComboBox", textbox: "AXTextField",
    searchbox: "AXSearchField", slider: "AXSlider",
  };
  if (porRol[role]) return porRol[role];
  if (el instanceof HTMLAnchorElement) return "AXLink";
  if (el.getAttribute("contenteditable") != null && el.getAttribute("contenteditable") !== "false") return "AXTextArea";
  if (el.tagName === "SUMMARY") return "AXDisclosureTriangle";
  return "AXButton";
}

function textosDomDiagnostico(el: Element): { title?: string; label?: string; placeholder?: string; help?: string; id?: string; value?: string } {
  const out: { title?: string; label?: string; placeholder?: string; help?: string; id?: string; value?: string } = {};

  const aria = limpioDiagnostico(el.getAttribute("aria-label"));
  let etiqueta = aria;
  if (!etiqueta && (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement)) {
    try {
      const l = el.labels && el.labels.length ? el.labels[0].textContent : "";
      etiqueta = limpioDiagnostico(l);
    } catch { /* noop */ }
  }
  if (etiqueta) out.label = etiqueta;

  const esCampo = el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement;
  if (!esCampo) {
    const t = limpioDiagnostico((el as HTMLElement).innerText || el.textContent);
    if (t) out.title = t;
  } else if (el instanceof HTMLInputElement && ["button", "submit", "reset"].includes((el.type || "").toLowerCase())) {
    const t = limpioDiagnostico(el.value);
    if (t) out.title = t;
  }

  const ph = limpioDiagnostico(el.getAttribute("placeholder"));
  if (ph) out.placeholder = ph;

  const ayuda = limpioDiagnostico(el.getAttribute("title"));
  if (ayuda) out.help = ayuda;

  const id = limpioDiagnostico(el.getAttribute("id"), 64);
  if (id) out.id = id;

  // Valor solo si no es secreto
  if (!esSecretoDomDiagnostico(el, out)) {
    if (el instanceof HTMLInputElement && !["button", "submit", "reset", "checkbox", "radio"].includes((el.type || "").toLowerCase())) {
      out.value = el.value;
    } else if (el instanceof HTMLTextAreaElement) {
      out.value = el.value;
    } else if (el instanceof HTMLSelectElement) {
      out.value = el.selectedOptions?.[0]?.text ?? el.value;
    }
  }

  return out;
}

function esSecretoDomDiagnostico(el: Element, textos: { title?: string; label?: string; placeholder?: string; help?: string; autocomplete?: string; type?: string }): boolean {
  if (el instanceof HTMLInputElement) {
    const tipo = (el.getAttribute("type") || "text").toLowerCase();
    if (tipo === "password") return true;
    const ac = (el.getAttribute("autocomplete") || "").toLowerCase();
    if (/(current-password|new-password|one-time-code|cc-number|cc-csc)/.test(ac)) return true;
  }
  if (el.closest("[data-secreto], [data-campo-seguro]")) return true;

  const nombre = (textos.title ?? "") + (textos.label ?? "") + (textos.placeholder ?? "") + (textos.help ?? "");
  if (/contraseña|password|pin|clave|token|secret/i.test(nombre)) return true;

  return false;
}

function limpioDiagnostico(s: string | null | undefined, max = 120): string {
  if (!s) return "";
  let t = "";
  for (const ch of String(s)) {
    if (/\p{Cf}/u.test(ch)) continue;
    t += /\p{Cc}/u.test(ch) ? " " : ch;
  }
  return t.replace(/\s+/g, " ").trim().slice(0, max);
}
