/**
 * Atajos globales del control directo dentro de StarSeed OS.
 *
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar),
 * `app/Sources/FreefallCore/Shortcuts.swift` (registro, conflictos y combos prohibidos).
 *
 * Solo funciones puras: sin red, sin disco, sin procesos. Nunca lanza.
 */

import type { KeyboardEvent } from "react";
import { parsearCombo } from "./gramatica-teclas";

export type AccionAtajo =
  | "hablar"
  | "abrir"
  | "pararTodo"
  | "paradaExtra"
  | "confirmar"
  | "cancelar";

export interface AtajosControl {
  hablar: string;
  abrir: string;
  pararTodo: string;
  paradaExtra: string | null;
  confirmar: string;
  cancelar: string;
}

/** Combos del sistema que NUNCA se deben robar (Freefall: GLOBAL_COMBOS + session combos). */
const COMBOS_PROHIBIDOS: ReadonlyArray<readonly string[]> = [
  ["cmd", "q"],
  ["cmd", "w"],
  ["control", "alt", "forwarddelete"],
  ["control", "alt", "delete"],
  ["cmd", "tab"],
  ["option", "f4"],
  ["control", "cmd", "q"],
  ["cmd", "shift", "q"],
  ["cmd", "option", "shift", "q"],
  ["cmd", "l"],
  ["control", "shift", "escape"],
];

function comboAString(combo: readonly string[]): string {
  return [...combo].sort().join("+");
}

/** Normaliza un combo de ajuste a array de teclas canónicas (sin lado, sin fn). */
function normalizarComboAtajo(combo: string): readonly string[] | null {
  const parsed = parsearCombo(combo);
  if (!parsed) return null;
  return parsed.map((k) => (k.startsWith("right") && k !== "right" ? k.slice(5) : k)).filter((k) => k !== "fn");
}

/** ¿Coincide el evento de teclado con el combo normalizado? */
export function coincideAtajo(evento: KeyboardEvent, comboNormalizado: readonly string[]): boolean {
  if (comboNormalizado.length === 0) return false;

  const teclasEvento = new Set<string>();

  if (evento.metaKey) teclasEvento.add("cmd");
  if (evento.ctrlKey) teclasEvento.add("control");
  if (evento.altKey) teclasEvento.add("option");
  if (evento.shiftKey) teclasEvento.add("shift");

  const tecla = evento.key.toLowerCase();
  const mapaTeclasEspeciales: Record<string, string> = {
    escape: "escape",
    esc: "escape",
    enter: "return",
    " ": "space",
    spacebar: "space",
    tab: "tab",
    backspace: "delete",
    delete: "forwarddelete",
    arrowup: "up",
    arrowdown: "down",
    arrowleft: "left",
    arrowright: "right",
    pageup: "pageup",
    pagedown: "pagedown",
    home: "home",
    end: "end",
    capslock: "capslock",
    insert: "insert",
    numlock: "numlock",
    scrolllock: "scrolllock",
    printscreen: "printscreen",
    pause: "pause",
    contextmenu: "contextmenu",
  };

  const teclaNormalizada = mapaTeclasEspeciales[tecla] ?? tecla;
  if (teclaNormalizada.length === 1 || Object.values(mapaTeclasEspeciales).includes(teclaNormalizada)) {
    teclasEvento.add(teclaNormalizada);
  } else if (tecla.startsWith("f") && /^f\d+$/.test(tecla)) {
    teclasEvento.add(tecla);
  }

  const comboSet = new Set(comboNormalizado);
  return comboSet.size === teclasEvento.size && [...comboSet].every((k) => teclasEvento.has(k));
}

/** Detecta conflictos: mismo combo en dos acciones, o combo del sistema prohibido. */
export function conflictos(atajos: AtajosControl): string[] {
  const errores: string[] = [];
  const vistos = new Map<string, AccionAtajo>();

  const acciones: Array<{ clave: AccionAtajo; combo: string | null }> = [
    { clave: "hablar", combo: atajos.hablar },
    { clave: "abrir", combo: atajos.abrir },
    { clave: "pararTodo", combo: atajos.pararTodo },
    { clave: "paradaExtra", combo: atajos.paradaExtra },
    { clave: "confirmar", combo: atajos.confirmar },
    { clave: "cancelar", combo: atajos.cancelar },
  ];

  for (const { clave, combo } of acciones) {
    if (!combo) continue;
    const normalizado = normalizarComboAtajo(combo);
    if (!normalizado) {
      errores.push(`Atajo «${clave}»: combo inválido «${combo}»`);
      continue;
    }
    const key = comboAString(normalizado);
    if (vistos.has(key)) {
      errores.push(`Combo «${combo}» usado por «${clave}» y «${vistos.get(key)}»`);
    } else {
      vistos.set(key, clave);
    }

    for (const prohibido of COMBOS_PROHIBIDOS) {
      if (comboAString(prohibido) === key) {
        errores.push(`Combo «${combo}» (${clave}) es un atajo del sistema prohibido`);
        break;
      }
    }
  }

  return errores;
}

/** Devuelve la acción que dispara el evento, o null si no coincide con ningún atajo. */
export function accionDeTecla(evento: KeyboardEvent, atajos: AtajosControl): AccionAtajo | null {
  const acciones: Array<{ clave: AccionAtajo; combo: string | null }> = [
    { clave: "hablar", combo: atajos.hablar },
    { clave: "abrir", combo: atajos.abrir },
    { clave: "pararTodo", combo: atajos.pararTodo },
    { clave: "paradaExtra", combo: atajos.paradaExtra },
    { clave: "confirmar", combo: atajos.confirmar },
    { clave: "cancelar", combo: atajos.cancelar },
  ];

  for (const { clave, combo } of acciones) {
    if (!combo) continue;
    const normalizado = normalizarComboAtajo(combo);
    if (!normalizado) continue;
    if (coincideAtajo(evento, normalizado)) return clave;
  }
  return null;
}