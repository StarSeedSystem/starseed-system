/**
 * FGU1221E · Primera mirada, «Ver la introducción» y autoprueba de la guía (FF-ONB-09, FF-ONB-30, FF-APP-46).
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar): autoprueba y primera mirada.
 * Casos escritos desde el encargo: falta cotejarlos con los originales.
 * El controlador y la sesión son los de verdad; son falsas las piezas de fuera (planificador, decisor, red y maquetación).
 */
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ControlDirectoSection } from "@/components/astraura/control-directo-section";
import { crearRegistroBloqueos } from "@/lib/control-directo/bloqueo-agente";
import { ControladorControlUI, __fijarControlDirectoUI } from "@/lib/control-directo/control-ui";
import { PASOS_GUIA } from "@/lib/control-directo/guia-estado";
import { guardarAjustesControl, leerAjustesControl } from "@/lib/control-directo/perfil";
import type { Planificador } from "@/lib/control-directo/sesion";

vi.mock("@/context/appearance-context", () => ({ useAppearance: () => ({ config: { themeStore: { activeMode: "primary" } } }) }));

const ESPERA = { timeout: 10_000 };
const LISTA = "[data-practica-lista]";
/** jsdom no maqueta: solo el escenario de práctica tiene sitio. */
const rectDe = (el: Element): number[] =>
  el.getAttribute("aria-label") === "Escenario de práctica" ? [10, 10, 300, 240]
  : el.matches(LISTA) ? [20, 20, 280, 80]
  : el.matches("[aria-label='Escenario de práctica'] input") ? [20, 120, 280, 44]
  : el.textContent === "Publicar" ? [20, 180, 100, 44] : [0, 0, 0, 0];
const red = vi.fn();
const modelo = vi.fn();
/** «baja» no necesita ningún modelo: si se le llama, queda anotado. */
const planificador: Planificador = { generar: async function* () { modelo(); yield "done"; } };
const mover = vi.fn();
let controlador: ControladorControlUI;

beforeEach(() => {
  localStorage.clear();
  for (const f of [red, modelo, mover]) f.mockClear();
  vi.stubGlobal("fetch", red);
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
    const [x, y, w, h] = rectDe(this);
    return { x, y, left: x, top: y, width: w, height: h, right: x + w, bottom: y + h, toJSON: () => ({}) } as DOMRect;
  });
  vi.spyOn(Element.prototype, "scrollHeight", "get").mockImplementation(function (this: Element) { return this.matches(LISTA) ? 200 : 0; });
  vi.spyOn(Element.prototype, "clientHeight", "get").mockImplementation(function (this: Element) { return this.matches(LISTA) ? 80 : 0; });
  controlador = new ControladorControlUI({
    objetivo: () => null,
    extra: {
      planificador,
      ejecutor: async () => { mover(); return { ok: true }; },
      decisor: async () => ({ esParaMi: true, yaHecho: false, esRiesgoso: false, planViejo: false, riesgo: 0 }),
      bloqueos: crearRegistroBloqueos(),
      cuadro: { ancho: 800, alto: 600 },
    },
  });
  __fijarControlDirectoUI(controlador);
});
afterEach(() => {
  cleanup();
  __fijarControlDirectoUI(null);
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const boton = (name: string) => screen.getByRole<HTMLButtonElement>("button", { name });
const pulsar = (name: string) => fireEvent.click(boton(name));
const titulo = () => screen.getByRole("heading", { level: 2, name: / de 10$/ }).textContent;
const abrirGuia = () => { render(<ControlDirectoSection />); pulsar("Ver la introducción"); };
const lineaDeEnsayo = () => screen.findByText(/^scroll /, { selector: "code" }, ESPERA);

describe("FGU1221E · introducción al control directo", () => {
  it("«Ver la introducción» abre la guía en el primer paso, también la segunda vez", () => {
    abrirGuia();
    expect(titulo()).toBe("Control directo · 1 de 10");
    pulsar("Seguir");
    pulsar("Cerrar");
    expect(screen.queryByRole("dialog")).toBeNull();
    pulsar("Ver la introducción");
    expect(titulo()).toBe("Control directo · 1 de 10");
  });

  it("«baja» da una línea scroll en ensayo, aunque la persona ya haya elegido un modo que actúa", async () => {
    guardarAjustesControl({ primerUso: "elegido", conducirPermitido: true, modo: "conducir" });
    controlador.abrir("programa");
    controlador.cerrar();
    expect(controlador.getSnapshot().modo).toBe("conducir");
    abrirGuia();
    pulsar("Seguir");
    pulsar("Prueba: baja");
    expect((await lineaDeEnsayo()).textContent).toMatch(/^scroll /);
    const { plan, modo, abierta } = controlador.getSnapshot();
    expect(plan.filter((l) => l.linea.startsWith("scroll"))).toEqual([expect.objectContaining({ simulada: true, ejecutada: false, origen: "reflejo" })]);
    for (const f of [mover, modelo, red]) expect(f).not.toHaveBeenCalled();
    expect([modo, abierta, leerAjustesControl().primerUso]).toEqual(["conducir", false, "elegido"]);
  });

  it("si algo externo está sin aceptar no prueba nada, lo dice y el primer uso sigue pendiente", async () => {
    guardarAjustesControl({ capas: { planificador: "externo" } });
    abrirGuia();
    pulsar("Seguir");
    pulsar("Prueba: baja");
    expect(await screen.findByText(/Antes decide qué puede salir/)).toBeTruthy();
    expect(controlador.getSnapshot().plan).toEqual([]);
    expect(leerAjustesControl().primerUso).toBe("pendiente");
  });

  it("autoprueba: recorre todos los pasos con sus puertas y la práctica, y termina «ensayado»", async () => {
    abrirGuia();
    for (const [i, paso] of PASOS_GUIA.entries()) {
      expect(titulo()).toContain(`${i + 1} de ${PASOS_GUIA.length}`);
      if (paso === "primera-mirada") { pulsar("Prueba: baja"); await lineaDeEnsayo(); }
      if (paso === "privacidad") { expect(boton("Seguir").disabled).toBe(true); pulsar("Solo local"); }
      if (paso === "practica") {
        fireEvent.click(await screen.findByRole("button", { name: "Abrir la práctica" }, ESPERA));
        pulsar("1. Ensayar");
        await screen.findByText(/^Ensayo terminado/, undefined, ESPERA);
        pulsar("Cerrar");
      }
      pulsar(paso === "final" ? "Terminar" : paso === "permisos" ? "Saltar por ahora" : "Seguir");
    }
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(leerAjustesControl().primerUso).toBe("ensayado");
    for (const f of [mover, modelo, red]) expect(f).not.toHaveBeenCalled();
  });
});
