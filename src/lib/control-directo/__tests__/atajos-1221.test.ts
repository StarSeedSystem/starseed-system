/**
 * FPA1221C · Atajos globales dentro de StarSeed.
 * Vectores de Freefall: Shortcuts.swift (registro, conflictos y combos prohibidos).
 */

import { describe, it, expect, vi } from "vitest";
import { coincideAtajo, conflictos, accionDeTecla, COMBOS_PROHIBIDOS_SISTEMA, TECLAS_PROHIBIDAS_SISTEMA, type EventoTecla } from "@/lib/control-directo/atajos";
import type { AjustesAtajosControl } from "@/lib/control-directo/perfil";

function makeEvento(key: string, mods: { altKey?: boolean; ctrlKey?: boolean; metaKey?: boolean; shiftKey?: boolean }): EventoTecla {
  return { key, ...mods };
}

describe("FF-HAB-01..05, FF-APP-54..57, FF-APP-59 · Atajos globales", () => {
  describe("coincideAtajo", () => {
    it("devuelve true cuando el evento coincide con el combo cmd+t", () => {
      const evento = makeEvento("t", { metaKey: true, ctrlKey: false, altKey: false, shiftKey: false });
      expect(coincideAtajo(evento, "cmd+t")).toBe(true);
    });

    it("devuelve true cuando el evento coincide con el combo control+t", () => {
      const evento = makeEvento("t", { ctrlKey: true, metaKey: false, altKey: false, shiftKey: false });
      expect(coincideAtajo(evento, "control+t")).toBe(true);
    });

    it("devuelve false cuando el evento no coincide", () => {
      const evento = makeEvento("s", { metaKey: true, ctrlKey: false, altKey: false, shiftKey: false });
      expect(coincideAtajo(evento, "cmd+o")).toBe(false);
    });
  });

  describe("conflictos", () => {
    it("detecta combo duplicado entre dos acciones", () => {
      const atajos: AjustesAtajosControl = {
        hablar: "control+t",
        abrir: "control+t",
        pararTodo: "esc",
        paradaExtra: null,
        confirmar: "enter",
        cancelar: "esc",
      };

      const resultado = conflictos(atajos);
      expect(resultado.length).toBeGreaterThan(0);
      const tipos = resultado.map((r) => r.tipo);
      expect(tipos).toContain("duplicado");
    });

    it("identifica combos prohibidos del sistema en macos", () => {
      const atajos: AjustesAtajosControl = {
        hablar: "cmd+q",
        abrir: "open",
        pararTodo: "cmd+q",
        paradaExtra: null,
        confirmar: "enter",
        cancelar: "esc",
      };

      const resultado = conflictos(atajos);
      const prohibidos = resultado.filter((r) => r.tipo === "prohibido");
      expect(prohibidos.length).toBeGreaterThan(0);
      expect(prohibidos[0].motivo).toBe("combo del sistema que no se debe robar");
    });
  });

  describe("accionDeTecla", () => {
    it("reconoce el combo de hablar con cmd+s", () => {
      const atajos: AjustesAtajosControl = {
        hablar: "control+s",
        abrir: "open",
        pararTodo: "escape",
        paradaExtra: null,
        confirmar: "enter",
        cancelar: "esc",
      };
      const evento = makeEvento("s", { metaKey: true, ctrlKey: false, altKey: false, shiftKey: false });
      expect(accionDeTecla(evento, atajos)).toBe("hablar");
    });

    it("reconoce el combo de abrir con control+o", () => {
      const atajos: AjustesAtajosControl = {
        hablar: "open",
        abrir: "control+o",
        pararTodo: "escape",
        paradaExtra: null,
        confirmar: "enter",
        cancelar: "esc",
      };
      const evento = makeEvento("o", { metaKey: true, ctrlKey: false, altKey: false, shiftKey: false });
      expect(accionDeTecla(evento, atajos)).toBe("abrir");
    });

    it("reconoce el combo de pararTodo con key 'escape'", () => {
      const atajos: AjustesAtajosControl = {
        hablar: "open",
        abrir: "say",
        pararTodo: "escape",
        paradaExtra: null,
        confirmar: "enter",
        cancelar: "esc",
      };
      const evento = makeEvento("escape", { altKey: false, ctrlKey: false, metaKey: false, shiftKey: false });
      expect(accionDeTecla(evento, atajos)).toBe("pararTodo");
    });

    it("reconoce el combo de paradaExtra con control+shift+z", () => {
      const atajosConExtra: AjustesAtajosControl = {
        hablar: "open",
        abrir: "say",
        pararTodo: "escape",
        paradaExtra: "control+shift+z",
        confirmar: "enter",
        cancelar: "esc",
      };
      const evento = makeEvento("z", { altKey: false, ctrlKey: true, metaKey: false, shiftKey: true });
      expect(accionDeTecla(evento, atajosConExtra)).toBe("paradaExtra");
    });

    it("devuelve 'desconocido' para combos no reconocidos", () => {
      const atajos: AjustesAtajosControl = {
        hablar: "open",
        abrir: "say",
        pararTodo: "escape",
        paradaExtra: null,
        confirmar: "enter",
        cancelar: "esc",
      };
      const evento = makeEvento("x", { altKey: false, ctrlKey: false, metaKey: false, shiftKey: false });
      expect(accionDeTecla(evento, atajos)).toBe("desconocido");
    });
  });

  describe("COMBOS_PROHIBIDOS_SISTEMA", () => {
    it("includes cmd+q y cmd+w en macos", () => {
      expect(COMBOS_PROHIBIDOS_SISTEMA.macos).toContain("cmd+q");
      expect(COMBOS_PROHIBIDOS_SISTEMA.macos).toContain("cmd+w");
    });

    it("includes ctrl+alt+delete en linux", () => {
      expect(COMBOS_PROHIBIDOS_SISTEMA.linux).toContain("ctrl+alt+delete");
    });

    it("includes ctrl+alt+backspace en linux", () => {
      expect(COMBOS_PROHIBIDOS_SISTEMA.linux).toContain("ctrl+alt+backspace");
    });
  });

  describe("TECLAS_PROHIBIDAS_SISTEMA", () => {
    it("includes las teclas F1-F12", () => {
      expect(TECLAS_PROHIBIDAS_SISTEMA.has("f1")).toBe(true);
      expect(TECLAS_PROHIBIDAS_SISTEMA.has("f12")).toBe(true);
    });
  });
});
