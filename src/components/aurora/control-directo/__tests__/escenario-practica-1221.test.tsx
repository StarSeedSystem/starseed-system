/**
 * FGU1221D · práctica con escenario dibujado: ensaya, actúa solo dentro y no usa la red.
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar), demo con guion.
 * Vectores escritos desde el encargo: falta cotejarlos con los originales.
 */
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BLOQUEOS_NEURONA } from "@/lib/control-directo/bloqueo-agente";
import type { LineaPlan } from "@/lib/control-directo/sesion";
import { EscenarioPractica, crearPractica, type ModoPractica } from "../escenario-practica";

vi.mock("@/context/appearance-context", () => ({ useAppearance: () => ({ config: { themeStore: { activeMode: "primary" } } }) }));

const LISTA = "[data-practica-lista]";
/** jsdom no maqueta: el escenario ocupa 300×240 desde (10,10) y el botón de fuera está en (600,500). */
const rectDe = (el: Element): number[] =>
  el.id === "fuera" ? [600, 500, 80, 40]
  : el.getAttribute("aria-label") === "Escenario de práctica" ? [10, 10, 300, 240]
  : el.matches(LISTA) ? [20, 20, 280, 80]
  : el.matches("input") ? [20, 120, 280, 44]
  : el.textContent === "Publicar" ? [20, 180, 100, 44] : [0, 0, 0, 0];
const red = vi.fn();

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
    const [x, y, w, h] = rectDe(this);
    return { x, y, left: x, top: y, width: w, height: h, right: x + w, bottom: y + h, toJSON: () => ({}) } as DOMRect;
  });
  vi.spyOn(Element.prototype, "scrollHeight", "get").mockImplementation(function (this: Element) { return this.matches(LISTA) ? 200 : 0; });
  vi.spyOn(Element.prototype, "clientHeight", "get").mockImplementation(function (this: Element) { return this.matches(LISTA) ? 80 : 0; });
  red.mockClear();
  for (const via of ["fetch", "XMLHttpRequest", "WebSocket", "EventSource"]) vi.stubGlobal(via, red);
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const pulsar = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const filas = () => within(screen.getByRole("list", { name: "Lo que hace Astraura" })).getAllByRole("listitem").map((l) => l.textContent);
function abrir() {
  const clicFuera = vi.fn();
  // Como en la introducción: dentro de un panel del control directo, donde nada puede ser objetivo.
  render(<><button id="fuera" onClick={clicFuera}>Publicar fuera</button><div data-control-directo=""><EscenarioPractica pausaMs={0} /></div></>);
  pulsar("Abrir la práctica");
  const raiz = screen.getByRole("group", { name: "Escenario de práctica" });
  return { raiz, clicFuera, campo: within(raiz).getByLabelText<HTMLInputElement>("Mensaje"), lista: raiz.querySelector(LISTA)! };
}
async function ensayar() {
  pulsar("1. Ensayar");
  await screen.findByText(/^Ensayo terminado/);
}
async function correr(raiz: HTMLElement, modo: ModoPractica, orden: string) {
  const lineas: LineaPlan[] = [];
  await crearPractica({ raiz, modo, guion: [orden], pausaMs: 0, alLinea: (l) => lineas.push(l), confirmar: async () => true }).ejecutar("Práctica: una prueba, con guion");
  return lineas;
}

describe("FGU1221D · práctica con escenario", () => {
  it("el ensayo enseña las 3 líneas con su veredicto y no cambia el escenario", async () => {
    const { raiz, campo, lista } = abrir();
    const antes = raiz.innerHTML;
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "2. Actuar en el escenario" }).disabled).toBe(true);
    await ensayar();
    expect(filas()).toEqual(["«baja»: lo haría scroll 160 60 0 60", "«pulsa Publicar»: te preguntaría press #2", "«escribe hola»: lo haría type #1 \"hola\""]);
    expect([raiz.innerHTML, campo.value, lista.scrollTop]).toEqual([antes, "", 0]);
    expect(red).not.toHaveBeenCalled();
  });

  it("al actuar baja la lista, pregunta, pulsa «Publicar» y escribe; el botón de fuera no recibe clic ni hay red", async () => {
    const { raiz, campo, lista, clicFuera } = abrir();
    await ensayar();
    pulsar("2. Actuar en el escenario");
    expect((await screen.findByRole("alert")).textContent).toContain("¿pulso «Publicar»?");
    expect(within(raiz).queryByText("Publicado (de mentira)")).toBeNull();
    pulsar("Aceptar");
    await screen.findByText(/^Hecho, solo dentro/);
    expect(within(raiz).getByText("Publicado (de mentira)")).toBeTruthy();
    expect([campo.value, lista.scrollTop, clicFuera.mock.calls.length]).toEqual(["hola", 60, 0]);
    expect(document.querySelector("[data-companero]")).not.toBeNull();
    expect(red).not.toHaveBeenCalled();
  });

  it("con «No» el botón no se pulsa", async () => {
    const { raiz } = abrir();
    await ensayar();
    pulsar("2. Actuar en el escenario");
    await screen.findByRole("alert");
    pulsar("No");
    await screen.findByText(/^Alguna orden no se hizo/);
    expect(within(raiz).queryByText("Publicado (de mentira)")).toBeNull();
  });

  it.each(["click 620 510", "scroll 620 510 0 60", "scroll 160 200 0 60", 'open "https://example.com"', "press cmd+a", 'type "x"', "copy 0 0 800 700"])("«%s» se rechaza en ensayo y al actuar", async (orden) => {
    const { raiz, campo, clicFuera } = abrir();
    for (const modo of ["ensayo", "conducir"] as const) {
      expect(await correr(raiz, modo, orden)).toMatchObject([{ linea: orden, veredicto: "denegar", ejecutada: false }]);
    }
    expect([clicFuera.mock.calls.length, campo.value, document.documentElement.scrollTop]).toEqual([0, "", 0]);
    expect(red).not.toHaveBeenCalled();
  });

  it("señala con tinta dentro del escenario sin tocarlo", async () => {
    const { raiz } = abrir();
    pulsar("Señalar con tinta");
    await screen.findByText(/^Lo señala con tinta/);
    const tinta = document.querySelector("[data-tinta] svg")!;
    expect(tinta.innerHTML.replace(/ (style|class)="[^"]*"/g, "")).toMatchInlineSnapshot(`"<g stroke="#007fff"><circle data-forma="circle" pathLength="1" stroke-width="3" stroke-opacity="1" fill="none" fill-opacity="0.18" cx="70" cy="202" r="58.62600113499065"></circle></g>"`);
    expect(within(raiz).queryByText("Publicado (de mentira)")).toBeNull();
  });

  it("cerrar la ventana mientras pregunta para la práctica y suelta la neurona", async () => {
    abrir();
    await ensayar();
    pulsar("2. Actuar en el escenario");
    await screen.findByRole("alert");
    expect(BLOQUEOS_NEURONA.titular("")).not.toBeNull();
    pulsar("Cerrar");
    await waitFor(() => expect(BLOQUEOS_NEURONA.titular("")).toBeNull());
  });
});
