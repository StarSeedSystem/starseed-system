// @vitest-environment jsdom
/**
 * FPA1221C · FF-HAB-01..05, FF-APP-54..57, FF-APP-59 · atajos dentro de StarSeed.
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar):
 * `Shortcuts.swift` (`ShortcutRules`) y `SystemShortcutsTests.swift` (el último de sus vectores).
 */
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CompaneroControl } from "@/components/aurora/control-directo/companero-control";
import { accionDeTecla, coincideAtajo, conflictos } from "../atajos";
import { ControladorControlUI } from "../control-ui";
import type { ControlDirecto } from "../crear-control";
import { ajustesPorDefecto, guardarAjustesControl, type AjustesAtajosControl } from "../perfil";

const con = (p: Partial<AjustesAtajosControl>): AjustesAtajosControl => ({ ...ajustesPorDefecto().atajos, hablar: "ctrl+alt+h", ...p });
const tecla = (key: string, o: KeyboardEventInit = {}) => new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...o });
const PARAR = { key: "k", code: "KeyK", ctrlKey: true, altKey: true };
const ABRIR = { key: "o", code: "KeyO", ctrlKey: true, shiftKey: true };

function montar(reales = true) {
  guardarAjustesControl({ primerUso: "elegido", atajos: con({ hablar: "ctrl+shift+h", abrir: "ctrl+shift+o", pararTodo: "ctrl+alt+k", paradaExtra: "f9" }) });
  const control = { ejecutar: vi.fn(() => new Promise(() => {})), detener: vi.fn(), registrarEsc: vi.fn(() => false), registrarEntradaUsuario: vi.fn() };
  const c = new ControladorControlUI({ crear: () => control as unknown as ControlDirecto, objetivo: () => null });
  render(createElement(CompaneroControl, { controlador: c, confiarSinteticos: reales }));
  const campo = document.body.appendChild(document.createElement("input"));
  return { c, control, campo };
}

beforeEach(() => localStorage.clear());
afterEach(() => {
  cleanup();
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

describe("reglas de los atajos", () => {
  it("de fábrica no hay nada que bloquee, y «hablar» y «abrir» son los de Freefall", () => {
    const f = ajustesPorDefecto().atajos;
    expect(conflictos(f).filter((x) => x.bloquea)).toEqual([]);
    expect(accionDeTecla(tecla(" ", { ctrlKey: true }), f)).toBe("hablar");
    expect(accionDeTecla(tecla(" ", { shiftKey: true, metaKey: true }), f)).toBe("abrir");
  });

  it("detecta la misma combinación en dos acciones, aunque se escriba distinto", () => {
    const x = conflictos(con({ hablar: "ctrl+alt+h", abrir: "option+control+h" }));
    expect(x).toHaveLength(1);
    expect(x[0]).toMatchObject({ acciones: ["hablar", "abrir"], bloquea: true });
  });

  it.each(["cmd+q", "cmd+w", "ctrl+alt+supr", "ctrl+alt+delete", "cmd+tab", "alt+f4", "shift+cmd+4", "ctrl+w"])("«%s» es del sistema: se avisa y no se roba", (combo) => {
    expect(conflictos(con({ abrir: combo }))).toMatchObject([{ acciones: ["abrir"], combo, bloquea: true }]);
  });

  it("una letra suelta, Esc o solo modificadores no valen; F9 y Ctrl+Mayús+Espacio sí", () => {
    for (const malo of ["h", "shift+h", "ctrl+esc", "ctrl+control"]) expect(conflictos(con({ abrir: malo }))[0]?.bloquea, malo).toBe(true);
    for (const bueno of ["f9", "ctrl+shift+space"]) expect(conflictos(con({ abrir: bueno })), bueno).toEqual([]);
    expect(conflictos(con({ hablar: "ctrl+space" }))).toMatchObject([{ bloquea: false }]);
    expect(accionDeTecla(tecla("h"), con({ pararTodo: "h" }))).toBeNull();
    expect(accionDeTecla(tecla("q", { metaKey: true }), con({ abrir: "cmd+q" }))).toBeNull();
  });

  it("coincide con los modificadores exactos y con la tecla física si el carácter cambia", () => {
    expect(coincideAtajo(tecla("K", { ctrlKey: true, shiftKey: true }), "ctrl+shift+k")).toBe(true);
    expect(coincideAtajo(tecla("k", { ctrlKey: true, shiftKey: true, altKey: true }), "ctrl+shift+k")).toBe(false);
    expect(coincideAtajo(tecla("˚", { code: "KeyK", altKey: true }), "option+k")).toBe(true);
    expect(coincideAtajo(tecla("a", { code: "KeyQ", altKey: true }), "option+q")).toBe(false); // teclado AZERTY
    expect(coincideAtajo(tecla("Delete", { altKey: true }), "alt+del")).toBe(true);
    expect(coincideAtajo(tecla("@", { code: "KeyQ", ctrlKey: true, altKey: true, modifierAltGraph: true }), "ctrl+alt+q")).toBe(false);
    expect(coincideAtajo(tecla("Escape"), "esc esc")).toBe(false);
  });
});

describe("los atajos en pantalla", () => {
  it.each([["parar todo", PARAR], ["parada extra", { key: "F9" }]])("«%s» detiene la sesión en marcha aunque el foco esté en un campo", async (_n, t) => {
    const { c, control, campo } = montar();
    act(() => void c.pedir("abre la biblioteca"));
    await waitFor(() => expect(control.ejecutar).toHaveBeenCalled());
    campo.focus();
    fireEvent.keyDown(campo, t);
    expect(control.detener).toHaveBeenCalledTimes(1);
    expect(control.registrarEntradaUsuario).not.toHaveBeenCalled();
  });

  it("un evento sintético no abre ni para nada", () => {
    const { c } = montar(false);
    const detener = vi.spyOn(c, "detener");
    fireEvent.keyDown(document.body, ABRIR);
    fireEvent.keyDown(document.body, PARAR);
    expect(c.getSnapshot().abierta).toBe(false);
    expect(detener).not.toHaveBeenCalled();
  });

  it("«abrir» dentro de un campo de otra app no abre la caja ni se come la tecla; fuera, sí", () => {
    const { c, campo } = montar();
    expect(fireEvent.keyDown(campo, ABRIR)).toBe(true);
    expect(c.getSnapshot().abierta).toBe(false);
    expect(fireEvent.keyDown(document.body, ABRIR)).toBe(false);
    expect(c.getSnapshot()).toMatchObject({ abierta: true, origen: "programa" });
  });

  it("«hablar» abre la caja y enciende el micrófono", async () => {
    const start = vi.fn();
    vi.stubGlobal("SpeechRecognition", class { start = start; stop() {} });
    montar();
    fireEvent.keyDown(document.body, { key: "H", code: "KeyH", ctrlKey: true, shiftKey: true });
    await waitFor(() => expect(start).toHaveBeenCalledTimes(1));
    expect(await screen.findByRole("button", { name: "Dejar de escuchar" })).toBeTruthy();
  });

  it("un atajo cambiado en Ajustes vale al momento, y uno del sistema se avisa al abrir", async () => {
    const { c } = montar();
    act(() => void guardarAjustesControl({ atajos: con({ abrir: "ctrl+shift+u", hablar: "cmd+q" }) }));
    fireEvent.keyDown(document.body, ABRIR);
    expect(c.getSnapshot().abierta).toBe(false);
    fireEvent.keyDown(document.body, { key: "U", ctrlKey: true, shiftKey: true });
    expect(await screen.findByText(/la usa el sistema para cerrar la app/)).toBeTruthy();
  });
});
