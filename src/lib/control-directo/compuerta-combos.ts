/**
 * Combinaciones de teclas, campos y apps que la compuerta de seguridad conoce.
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar),
 * `safety/gate.py` y `brain/loop.py` (atajos globales y de sesión).
 *
 * Nombres de tecla internos (los de la gramática): `cmd` es Cmd en Mac y la tecla Windows/Super en
 * Windows y Linux, `option` es Alt, `control` es Ctrl. Puro, sin `node:*`, nunca lanza.
 */

import type { Orden, ElementoTabla } from "./gramatica-tipos";
import type { Plataforma } from "./gramatica-teclas";
import { normalizarTecla } from "./gramatica-teclas";
import { quitarEspacios } from "./gramatica-unicode";
import { nombresElemento } from "./gramatica";
import { SALTOS_LINEA, tieneSaltoLinea } from "./compuerta-texto";
import { py, busca } from "./compuerta-regex";

type Combo = readonly string[];

/** Mover a la papelera, vaciarla, borrar sin papelera. */
export const COMBOS_BORRAR: readonly Combo[] = [["cmd", "delete"], ["cmd", "shift", "delete"], ["cmd", "option", "delete"]];
/** Windows y Linux: Mayús+Supr borra sin papelera. */
export const COMBOS_BORRAR_PC: readonly Combo[] = [["shift", "forwarddelete"]];
/** Windows: Win+R abre Ejecutar y Win+L bloquea el equipo. */
export const COMBOS_SISTEMA_WINDOWS: readonly Combo[] = [["cmd", "r"], ["cmd", "l"]];
/** Salir de una app y cerrar una ventana o pestaña: preguntan siempre, también con confirmaciones apagadas. */
export const COMBOS_CERRAR: readonly Combo[] = [["cmd", "q"], ["cmd", "w"]];
export const COMBOS_CERRAR_PC: readonly Combo[] = [["option", "f4"], ["control", "f4"], ["control", "w"], ["control", "q"]];
/** Atajos de enviar: Cmd+Return (Mail, Mensajes, Slack, Gmail, Outlook), Cmd+Mayús+D (Mail). */
export const COMBOS_ENVIAR: readonly Combo[] = [["cmd", "return"], ["cmd", "shift", "d"]];
export const COMBOS_ENVIAR_PC: readonly Combo[] = [["control", "return"], ["option", "s"]];
/** Ctrl+M y Ctrl+J ejecutan la línea en una terminal, como Return. */
export const COMBOS_RETURN: readonly Combo[] = [["control", "m"], ["control", "j"]];

export const RAZON_CERRAR = "quits or closes";
export const RAZON_SISTEMA = "opens Run or locks the PC";

/** Navegación, portapapeles y vista: no pueden enviar, borrar ni comprar. */
export const COMBOS_SEGUROS: readonly Combo[] = [
  ["cmd", "l"], ["cmd", "t"], ["cmd", "f"], ["cmd", "c"], ["cmd", "a"], ["cmd", "z"], ["cmd", "space"], ["cmd", "tab"],
  ["cmd", "shift", "t"], ["cmd", "r"], ["cmd", "["], ["cmd", "]"], ["cmd", "="], ["cmd", "+"], ["cmd", "-"],
  ["shift", "tab"], ["cmd", "shift", "tab"], ["control", "tab"], ["control", "shift", "tab"],
];
export const COMBOS_SEGUROS_PC: readonly Combo[] = [
  ...["l", "t", "f", "c", "a", "z", "r", "tab", "=", "+", "-"].map((k) => ["control", k]),
  ["shift", "tab"], ["option", "tab"], ["control", "shift", "tab"], ["control", "shift", "t"],
];

/** Teclas que pulsan lo que tiene el foco. */
export const TECLAS_FOCO: ReadonlySet<string> = new Set(["return", "space"]);
export const TECLAS_SEGURAS: ReadonlySet<string> = new Set(["up", "down", "left", "right", "tab", "escape", "pageup", "pagedown", "home", "end"]);
export const TECLAS_MODIFICADORAS: ReadonlySet<string> = new Set(["cmd", "control", "option", "shift", "fn"]);
export const MODIFICADORES_ACORDE: ReadonlySet<string> = new Set(["cmd", "control", "option"]);

// ── Atajos globales (modo segundo plano) y de sesión (siempre prohibidos) ───────────

/** macOS: bloquear, cerrar sesión, Forzar salida, reposo, reiniciar, apagar. Nunca se envían. */
export const COMBOS_SESION_MACOS: readonly Combo[] = [
  ["control", "cmd", "q"], ["cmd", "shift", "q"], ["cmd", "option", "shift", "q"], ["cmd", "option", "escape"],
  ["cmd", "option", "shift", "escape"],
];
/** Windows y Linux: bloquear (Win+L), cerrar sesión o el administrador de tareas (Ctrl+Alt+Supr, Ctrl+Mayús+Esc). */
export const COMBOS_SESION_PC: readonly Combo[] = [
  ["cmd", "l"], ["control", "option", "forwarddelete"], ["control", "option", "delete"], ["control", "shift", "escape"],
];
const COMBOS_SISTEMA_MACOS: readonly Combo[] = [
  ["cmd", "option", "d"], ["cmd", "f5"], ["cmd", "option", "f5"], ["control", "f2"], ["control", "f3"], ["control", "f8"],
];
/** Atajos que maneja el sistema, no la app de delante (`GLOBAL_COMBOS`). */
export const COMBOS_GLOBALES: Readonly<Record<Plataforma, readonly Combo[]>> = {
  macos: [["cmd", "space"], ["cmd", "option", "space"], ["cmd", "tab"], ["cmd", "shift", "tab"], ...COMBOS_SESION_MACOS, ...COMBOS_SISTEMA_MACOS],
  windows: [["cmd"], ["cmd", "s"], ["cmd", "r"], ["cmd", "tab"], ["control", "escape"], ["option", "tab"], ["option", "shift", "tab"]],
  linux: [["cmd"], ["cmd", "space"], ["cmd", "tab"], ["option", "tab"], ["option", "shift", "tab"], ["option", "f2"]],
};
/** macOS: capturas de pantalla (Cmd+Mayús+3/4/5, con o sin Control), fuera de la app compartida. */
export const COMBOS_CAPTURA: readonly Combo[] = ["3", "4", "5"].flatMap((k) => [["cmd", "shift", k], ["cmd", "shift", k, "control"]]);

// ── Utilidades de conjuntos ─────────────────────────────────────────────────────

/** rightcmd → cmd (un modificador de la derecha cuenta como el modificador). */
export function sinLado(k: string): string {
  return k.startsWith("right") && k !== "right" ? k.slice(5) : k;
}

/** Nombre interno de una tecla que reporta el cliente (`ctrl`, `alt`, `win`, `CTRL`…). */
export function teclaReportada(nombre: string, plataforma?: Plataforma): string {
  const bajo = quitarEspacios(String(nombre)).toLowerCase();
  if (bajo.startsWith("mouse")) return "mouse";
  const n = normalizarTecla(bajo, { plataforma });
  return sinLado(n ?? bajo);
}

export function contiene(teclas: ReadonlySet<string>, combo: Combo): boolean {
  return combo.every((k) => teclas.has(k));
}

export function algunoContenido(teclas: ReadonlySet<string>, combos: readonly Combo[]): boolean {
  return combos.some((c) => contiene(teclas, c));
}

export function igualA(teclas: ReadonlySet<string>, combo: Combo): boolean {
  return teclas.size === new Set(combo).size && contiene(teclas, combo);
}

export function unirCombo(teclas: Iterable<string>): string {
  return [...teclas].sort().join("+");
}

/** Las teclas de un acorde como se comparan: modificadores de la derecha como los de la izquierda, sin fn ni globe. */
export function teclasAcorde(teclas: readonly string[]): Set<string> {
  const s = new Set(teclas.map(sinLado));
  s.delete("fn");
  s.delete("globe");
  return s;
}

/** ¿Es un atajo del sistema en esta plataforma? (`global_shortcut`) */
export function atajoGlobal(o: Orden, plataforma: Plataforma): boolean {
  if (o.verbo !== "press") return false;
  const t = teclasAcorde(o.args.keys);
  return COMBOS_GLOBALES[plataforma].some((c) => igualA(t, c));
}

/** ¿Es un atajo de sesión (bloquear, cerrar sesión, forzar salida)? Prohibido en todo modo que actúa. */
export function atajoSesion(o: Orden, plataforma: Plataforma): boolean {
  if (o.verbo !== "press") return false;
  const t = teclasAcorde(o.args.keys);
  const lista = plataforma === "macos" ? COMBOS_SESION_MACOS : COMBOS_SESION_PC;
  return lista.some((c) => igualA(t, c));
}

/** Atajo que el modo conducir privado (una sola app) rechaza: global, o una captura en Mac. */
export function atajoConducirPrivado(o: Orden, plataforma: Plataforma): boolean {
  if (atajoGlobal(o, plataforma)) return true;
  if (o.verbo !== "press" || plataforma !== "macos") return false;
  const t = teclasAcorde(o.args.keys);
  return COMBOS_CAPTURA.some((c) => igualA(t, c));
}

// ── Campos donde Return puede enviar ────────────────────────────────────────────

/** Entradas de texto como las reportan los clientes (AX de macOS; UIA de Windows y AT-SPI de Linux). */
export const ROLES_ENTRADA: ReadonlySet<string> = new Set(["AXTextField", "AXTextArea", "AXSearchField", "AXComboBox", "field", "combobox", "document", "textbox", "searchbox", "input", "textarea"]);
/** Una sola línea: ahí Return de un campo de búsqueda o de dirección solo busca o abre. */
export const ROLES_UNA_LINEA: ReadonlySet<string> = new Set(["AXTextField", "AXSearchField", "AXComboBox", "field", "combobox", "textbox", "searchbox", "input"]);
const IDS_BARRA_DIRECCION = new Set(["web_browser_address_and_search_field", "urlbar-input"]);
const NOMBRES_BARRA_DIRECCION = new Set(["address and search bar", "search or enter address"]);

/** Un campo de búsqueda de verdad o la barra de direcciones del navegador. */
export function campoBusquedaODireccion(el: ElementoTabla): boolean {
  const rol = String(el.role ?? "");
  if (rol === "AXSearchField" || rol === "searchbox") return true;
  if (!ROLES_UNA_LINEA.has(rol)) return false;
  const id = el.id;
  if (typeof id === "string" && IDS_BARRA_DIRECCION.has(id.trim().toLowerCase())) return true;
  return nombresElemento(el).some((n) => NOMBRES_BARRA_DIRECCION.has(n.toLowerCase()));
}

/** Apps de documentos y editores (bundle id en minúsculas) donde Return en un área de texto es un salto. */
export const APPS_DOCUMENTO: ReadonlySet<string> = new Set([
  "com.apple.notes", "com.apple.textedit", "com.apple.iwork.pages", "com.microsoft.word", "md.obsidian", "net.shinyfrog.bear",
]);
export const APPS_EDITOR_CODIGO: ReadonlySet<string> = new Set([
  "com.apple.dt.xcode", "com.microsoft.vscode", "com.todesktop.230313mzl4w4u92", "com.jetbrains.intellij",
  "com.jetbrains.intellij.ce", "com.jetbrains.pycharm", "com.jetbrains.pycharm.ce", "com.jetbrains.webstorm",
  "com.jetbrains.goland", "com.jetbrains.clion", "com.jetbrains.rider", "com.jetbrains.rubymine", "com.jetbrains.phpstorm",
  "com.jetbrains.datagrip", "com.jetbrains.rustrover", "com.sublimetext.3", "com.sublimetext.4",
]);
const ROLES_MULTILINEA = new Set(["AXTextArea", "document", "textarea"]);
const AREA_EDITOR_CODIGO = py(String.raw`^(source editor|editor content|editor for)\b`, { i: true });
const PARECE_CHAT = py(
  String.raw`\b(chat|message|reply|comment|ask|prompt|agent|composer|copilot|assistant|send|question|post|write|input|mensaje|responder|comentario|pregunta|enviar|escribe)`,
  { i: true },
);
const PARECE_TERMINAL = py(String.raw`\b(terminal|console|shell|bash|zsh|fish|powershell|pwsh|cmd|ssh|tty|consola)\b`, { i: true });

/** Sus nombres y lo que lo rodea: antecesor, diálogo, capa o contexto. */
export function alrededorElemento(el: ElementoTabla): string[] {
  const out = nombresElemento(el);
  for (const k of ["ancestor", "dialog", "layer", "context"]) {
    const v = el[k];
    if (typeof v === "string" && v.trim()) out.push(v.trim());
  }
  return out;
}

/** Área de texto de un editor donde Return es un salto de línea. Nunca si parece chat o terminal. */
export function areaEditor(el: ElementoTabla, app: string | null | undefined): boolean {
  const a = (app ?? "").toLowerCase();
  const enDocumento = APPS_DOCUMENTO.has(a);
  if ((!enDocumento && !APPS_EDITOR_CODIGO.has(a)) || !ROLES_MULTILINEA.has(String(el.role ?? ""))) return false;
  const alrededor = alrededorElemento(el).map((n) => n.replace(/_/g, " "));
  if (alrededor.some((n) => busca(PARECE_CHAT, n) || busca(PARECE_TERMINAL, n))) return false;
  if (APPS_EDITOR_CODIGO.has(a)) return nombresElemento(el).some((n) => busca(AREA_EDITOR_CODIGO, n));
  return true;
}

/** Una entrada de texto cuyo Return puede enviar o publicar (`return_may_send`). */
export function returnPuedeEnviar(el: unknown, app?: string | null): boolean {
  if (!el || typeof el !== "object") return false;
  const e = el as ElementoTabla;
  if (!ROLES_ENTRADA.has(String(e.role ?? "")) || campoBusquedaODireccion(e)) return false;
  return !areaEditor(e, app);
}

// ── Órdenes ─────────────────────────────────────────────────────────────────────

const VERBOS_TEXTO: ReadonlySet<string> = new Set(["type", "el_type"]);

export function esVerboTexto(o: Orden): o is Extract<Orden, { verbo: "type" | "el_type" }> {
  return VERBOS_TEXTO.has(o.verbo);
}

export function textoDe(o: Orden): string {
  return esVerboTexto(o) ? o.args.text : "";
}

/** `press` o `hold` de Return, con o sin modificadores. */
export function pulsaReturn(o: Orden): boolean {
  if (o.verbo === "press") return o.args.keys.includes("return");
  return o.verbo === "hold" && o.args.key === "return";
}

/** `press` o `hold` de Espacio o Return: pulsa lo que tenga el foco. */
export function esTeclaFoco(o: Orden): boolean {
  if (o.verbo === "press") return o.args.keys.some((k) => TECLAS_FOCO.has(k));
  return o.verbo === "hold" && TECLAS_FOCO.has(o.args.key);
}

/** Espacio o Return llegan a lo que tiene el foco: la tecla, o texto con espacio o salto. */
export function pulsaFoco(o: Orden): boolean {
  if (esTeclaFoco(o)) return true;
  const t = textoDe(o);
  return esVerboTexto(o) && (t.includes(" ") || tieneSaltoLinea(t));
}

const CONTROL = /\p{Cc}/u;
const FORMATO = /[\p{Cc}\p{Cf}]/u;

/** Dónde el texto puede sacar el foco del campo (Tab, retroceso de tab, Esc…), o -1. */
export function saleDelCampoEn(texto: string): number {
  let i = 0;
  for (const c of texto) {
    if (!SALTOS_LINEA.has(c) && CONTROL.test(c)) return i;
    i += c.length;
  }
  return -1;
}

/** Un Tab en mitad del texto y luego un espacio o salto pulsa lo que tomó el foco. */
export function tabLuegoPulsa(texto: string): boolean {
  const i = saleDelCampoEn(texto);
  if (i < 0) return false;
  const resto = texto.slice(i);
  return resto.includes(" ") || tieneSaltoLinea(resto);
}

/** Una línea de texto llano: sin saltos, sin caracteres de control ni de formato. */
export function lineaLlana(texto: string): boolean {
  return !tieneSaltoLinea(texto) && !FORMATO.test(texto);
}

/** La tecla con la que baja un carácter tecleado, para los acordes con teclas retenidas. */
export function teclaTecleada(c: string): string {
  if (SALTOS_LINEA.has(c)) return "return";
  if (c === " ") return "space";
  if (c === "\t") return "tab";
  return c.toLowerCase();
}

/** El texto tras el último salto que termina una línea, o `null` (`line_after`). */
export function lineaDespues(texto: string): string | null {
  const cps = Array.from(texto);
  for (let i = cps.length - 1; i >= 0; i--) {
    if (SALTOS_LINEA.has(cps[i]) && !(i > 0 && cps[i - 1] === "\\")) return cps.slice(i + 1).join("");
  }
  return null;
}
