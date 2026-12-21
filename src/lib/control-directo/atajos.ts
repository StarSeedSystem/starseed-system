/**
 * Atajos globales dentro de StarSeed OS: hablar, abrir, parar todo y parada extra.
 *
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar):
 * `app/Sources/FreefallCore/Shortcuts.swift` (registro, conflicto y combos prohibidos).
 *
 * Tres funciones principales:
 * - `coincideAtajo`: compara un evento de tecla con un combo configurado.
 * - `conflictos`: detecta combos duplicados o prohibidos del sistema.
 * - `accionDeTecla`: da el tipo de acción basado en el combo presionado.
 */

import type { Plataforma } from "./gramatica-teclas";
import { parsearCombo, banderasDe, MODIFICADORES, normalizarTecla } from "./gramatica-teclas";
import type { AjustesAtajosControl } from "./perfil";

export type EventoTecla = {
  key: string;
  code?: string;
  altKey?: boolean;
  ctrlKey?: boolean;
  metaKey?: boolean;
  shiftKey?: boolean;
  plataforma?: Plataforma;
};

export type AccionAtajo = "hablar" | "abrir" | "pararTodo" | "paradaExtra" | "confirmar" | "cancelar" | "desconocido";

export const COMBOS_PROHIBIDOS_SISTEMA: Readonly<Record<Plataforma, readonly string[]>> = {
  macos: ["cmd+q", "cmd+w", "cmd+tab", "cmd+option+esc", "cmd+option+shift+q", "ctrl+cmd+q", "alt+f4"],
  windows: ["control+alt+dead", "control+shift+esc", "alt+f4", "win+l", "win+r"],
  linux: ["ctrl+alt+backspace", "ctrl+alt+delete", "ctrl+alt+escape"],
};

export const TECLAS_PROHIBIDAS_SISTEMA: ReadonlySet<string> = new Set([
  "f1", "f2", "f3", "f4", "f5", "f6", "f7", "f8", "f9", "f10", "f11", "f12",
]);

function obtenerComboDesdeEvento(e: EventoTecla): string {
  const mods: string[] = [];
  if (e.metaKey) mods.push("cmd");
  if (e.ctrlKey) mods.push("control");
  if (e.altKey) mods.push("option");
  if (e.shiftKey) mods.push("shift");

  const teclaBase = e.code ?? e.key;
  const nombreTecla = normalizarTecla(teclaBase, { plataforma: e.plataforma });
  if (!nombreTecla) return "";

  const parte = mods.concat([nombreTecla]).join("+");
  return parte.toLowerCase();
}

const esModificador = (s: string): boolean => MODIFICADORES.has(s) || s === "alt";

export function coincideAtajo(evento: EventoTecla, combo: string): boolean {
  const comboNormalizado = combo.toLowerCase().replace(/\s+/g, "");
  const eventoNormalizado = obtenerComboDesdeEvento(evento);

  if (!eventoNormalizado || !comboNormalizado) return false;

  const comboPartes = comboNormalizado.split("+");
  const eventoPartes = eventoNormalizado.split("+");

  if (comboPartes.length !== eventoPartes.length) return false;

  for (let i = 0; i < comboPartes.length; i++) {
    const parteCombo = comboPartes[i];
    const parteEvento = eventoPartes[i];

    if (parteCombo === parteEvento) continue;

    if (parteCombo === "option" && parteEvento === "alt") continue;
    if (parteCombo === "alt" && parteEvento === "option") continue;

    if (esModificador(parteCombo) && esModificador(parteEvento)) continue;

    return false;
  }

  return true;
}

export interface ResultadoConflicto {
  tipo: "duplicado" | "prohibido";
  combo: string;
  accion1: string;
  accion2?: string;
  motivo?: string;
}

export function conflictos(atajos: AjustesAtajosControl): ResultadoConflicto[] {
  const resultado: ResultadoConflicto[] = [];
  const plataforma = (atajos.pararTodo?.includes?.("cmd") ? "macos" : "windows") as Plataforma;

  const pares: Array<[string, string]> = [
    ["hablar", atajos.hablar!],
    ["abrir", atajos.abrir!],
    ["pararTodo", atajos.pararTodo!],
    ["paradaExtra", atajos.paradaExtra ?? ""],
    ["confirmar", atajos.confirmar!],
    ["cancelar", atajos.cancelar!],
  ];

  const vistos = new Map<string, string>();

  for (const [accion, comboStr] of pares) {
    if (!comboStr) continue;

    const combo = comboStr.toLowerCase().replace(/\s+/g, "");

    if (vistos.has(combo)) {
      resultado.push({
        tipo: "duplicado",
        combo,
        accion1: vistos.get(combo)!,
        accion2: accion,
        motivo: "dos acciones usan el mismo combo",
      });
    } else {
      vistos.set(combo, accion);
    }

    const prohibidos = COMBOS_PROHIBIDOS_SISTEMA[plataforma] ?? [];
    if (prohibidos.includes(combo)) {
      resultado.push({
        tipo: "prohibido",
        combo,
        accion1: accion,
        motivo: "combo del sistema que no se debe robar",
      });
    }
  }

  return resultado;
}

export function accionDeTecla(evento: EventoTecla, atajos: AjustesAtajosControl): AccionAtajo {
  const combos: Array<[string, AccionAtajo]> = [
    [atajos.hablar, "hablar"],
    [atajos.abrir, "abrir"],
    [atajos.pararTodo, "pararTodo"],
    [atajos.paradaExtra || "", "paradaExtra"],
    [atajos.confirmar, "confirmar"],
    [atajos.cancelar, "cancelar"],
  ];

  for (const [combo, accion] of combos) {
    if (combo && coincideAtajo(evento, combo)) {
      return accion;
    }
  }

  return "desconocido";
}