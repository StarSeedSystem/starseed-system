/**
 * Nombres de tecla → códigos de tecla virtuales de macOS (teclado ANSI) y banderas de modificador.
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar), `act/keys.py`.
 *
 * Solo datos y funciones puras: el parser, la compuerta y los ejecutores (DOM, Tauri, Android,
 * control remoto) comparten la misma tabla. Los nombres internos son los de Quartz en todas las
 * plataformas; cada ejecutor los traduce a su sistema.
 */

import { quitarEspacios } from "./gramatica-unicode";

export type Plataforma = "macos" | "windows" | "linux";

export const CODIGOS_TECLA: Readonly<Record<string, number>> = {
  // letras
  a: 0, s: 1, d: 2, f: 3, h: 4, g: 5, z: 6, x: 7, c: 8, v: 9, b: 11, q: 12, w: 13, e: 14, r: 15,
  y: 16, t: 17, o: 31, u: 32, i: 34, p: 35, l: 37, j: 38, k: 40, n: 45, m: 46,
  // dígitos
  "1": 18, "2": 19, "3": 20, "4": 21, "6": 22, "5": 23, "9": 25, "7": 26, "8": 28, "0": 29,
  // puntuación
  "=": 24, "+": 24, "-": 27, "]": 30, "[": 33, "'": 39, ";": 41, "\\": 42, ",": 43, "/": 44, ".": 47, "`": 50,
  // teclas con nombre
  return: 36, tab: 48, space: 49, delete: 51, escape: 53, forwarddelete: 117, home: 115, end: 119,
  pageup: 116, pagedown: 121, left: 123, right: 124, down: 125, up: 126, help: 114, capslock: 57,
  f1: 122, f2: 120, f3: 99, f4: 118, f5: 96, f6: 97, f7: 98, f8: 100, f9: 101, f10: 109, f11: 103, f12: 111,
  volumeup: 72, volumedown: 73, mute: 74,
  // modificadores
  cmd: 55, shift: 56, option: 58, control: 59, fn: 63, rightcmd: 54, rightshift: 60, rightoption: 61,
  rightcontrol: 62,
};

export const ALIAS_TECLA: Readonly<Record<string, string>> = {
  command: "cmd", meta: "cmd", super: "cmd", win: "cmd", "⌘": "cmd",
  rightwin: "rightcmd", rightalt: "rightoption", rightctrl: "rightcontrol",
  alt: "option", opt: "option", "⌥": "option",
  ctrl: "control", ctl: "control", "⌃": "control",
  "⇧": "shift",
  enter: "return", ret: "return", "↩": "return",
  esc: "escape",
  backspace: "delete", bksp: "delete", del: "forwarddelete",
  pgup: "pageup", pgdn: "pagedown", page_up: "pageup", page_down: "pagedown",
  arrowleft: "left", arrowright: "right", arrowup: "up", arrowdown: "down",
  spacebar: "space",
  minus: "-", equal: "=", equals: "=", comma: ",", period: ".", slash: "/", backslash: "\\",
  semicolon: ";", quote: "'", backtick: "`", grave: "`", plus: "+",
};

export const BANDERAS_MODIFICADOR: Readonly<Record<string, number>> = {
  shift: 0x00020000, control: 0x00040000, option: 0x00080000, cmd: 0x00100000, fn: 0x00800000,
  rightshift: 0x00020000, rightcontrol: 0x00040000, rightoption: 0x00080000, rightcmd: 0x00100000,
};

/** Teclas modificadoras (`MODIFIERS`). */
export const MODIFICADORES: ReadonlySet<string> = new Set(Object.keys(BANDERAS_MODIFICADOR));

export interface OpcionesTecla {
  /** El cerebro lee las teclas como en Windows: allí «Delete» es suprimir. */
  plataforma?: Plataforma;
}

function tiene(tabla: Readonly<Record<string, unknown>>, k: string): boolean {
  return Object.prototype.hasOwnProperty.call(tabla, k);
}

/** Nombre canónico de una tecla, o `null` si no se conoce (`normalize_key`). */
export function normalizarTecla(nombre: string, opciones: OpcionesTecla = {}): string | null {
  let k = quitarEspacios(nombre).toLowerCase();
  if (!k) return null;
  if (Array.from(k).length === 1 && tiene(CODIGOS_TECLA, k)) return k;
  // En Windows la tecla Delete es suprimir; Retroceso sigue siendo «delete».
  if (opciones.plataforma === "windows" && k === "delete") return "forwarddelete";
  if (tiene(ALIAS_TECLA, k)) k = ALIAS_TECLA[k];
  return tiene(CODIGOS_TECLA, k) ? k : null;
}

/** «cmd+shift+t» → ["cmd", "shift", "t"]; `null` si alguna tecla no existe (`parse_combo`). */
export function parsearCombo(combo: string, opciones: OpcionesTecla = {}): string[] | null {
  const texto = quitarEspacios(combo);
  if (texto === "+") return null;
  let partes = texto.split(" ").join("").split("+");
  // «cmd++» es cmd y «+»: la parte vacía del final es el «+».
  if (partes.length > 0 && partes[partes.length - 1] === "" && texto.endsWith("++")) {
    partes = [...partes.slice(0, -2), "+"];
  }
  const teclas: string[] = [];
  for (const p of partes) {
    if (!p) return null;
    const n = normalizarTecla(p, opciones);
    if (n === null) return null;
    teclas.push(n);
  }
  return teclas.length > 0 ? teclas : null;
}

/** Banderas de modificador de un conjunto de teclas (`flags_for`). */
export function banderasDe(teclas: Iterable<string>): number {
  let f = 0;
  for (const k of teclas) f |= tiene(BANDERAS_MODIFICADOR, k) ? BANDERAS_MODIFICADOR[k] : 0;
  return f;
}
