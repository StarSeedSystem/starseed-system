// @vitest-environment jsdom
/**
 * FTI1221C · capa visual de tinta.
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar), capa de dibujo.
 */
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { controlDirectoUI } from "@/lib/control-directo/control-ui";
import type { ArgsDibujo, Orden } from "@/lib/control-directo/gramatica-tipos";
import { CapaTinta as ModeloTinta } from "@/lib/control-directo/tinta";
import { anclarTinta } from "@/lib/control-directo/tinta-anclaje";
import { CapaTinta, recorteOrbe, tintaViva } from "../capa-tinta";

const orden = (verbo: string, args: ArgsDibujo = {}) => ({ tipo: "orden", verbo, args, raw: verbo, indice: 0, fuente: null }) as Orden;
function dosTrazos(): ModeloTinta {
  const m = new ModeloTinta();
  m.aplicar(orden("circle", { x: 100, y: 120, r: 30, label: "Publicar" }));
  m.aplicar(orden("arrow", { x1: 10, y1: 10, x2: 200, y2: 90, straight: true }));
  return m;
}
const formas = (c: HTMLElement) => c.querySelectorAll("[data-forma]");
const capaDe = (c: HTMLElement) => c.querySelector<HTMLElement>("[data-tinta]")!;
const matchMediaOriginal = window.matchMedia;

afterEach(() => {
  cleanup();
  window.matchMedia = matchMediaOriginal;
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("FTI1221C · capa de tinta", () => {
  it("pinta el círculo y la flecha de la capa, con su etiqueta", () => {
    const { container } = render(<CapaTinta tinta={dosTrazos()} />);
    const circulo = container.querySelector("circle[data-forma='circle']")!;
    expect([circulo.getAttribute("cx"), circulo.getAttribute("cy"), circulo.getAttribute("r")]).toEqual(["100", "120", "30"]);
    expect(container.querySelector("path[data-forma='arrow']")!.getAttribute("d")).toMatch(/^M 10 10 L 200 90 M /);
    expect(formas(container)).toHaveLength(2);
    expect(capaDe(container).textContent).toContain("Publicar");
  });

  it("un Esc de la persona borra la tinta sin parar la sesión ni tragarse la tecla", () => {
    const detener = vi.spyOn(controlDirectoUI(), "detener");
    const tinta = dosTrazos();
    const { container } = render(<CapaTinta tinta={tinta} confiarSinteticos />);
    const sinTragar = fireEvent.keyDown(window, { key: "Escape" });
    expect(formas(container)).toHaveLength(0);
    expect(tinta.trazos()).toHaveLength(0);
    expect(detener).not.toHaveBeenCalled();
    expect(sinTragar).toBe(true);
  });

  it("un Esc sintético (el del agente) no borra", () => {
    const { container } = render(<CapaTinta tinta={dosTrazos()} />);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(formas(container)).toHaveLength(2);
  });

  it("anima el trazo, salvo con «reducir movimiento»", () => {
    const animadas = (c: HTMLElement) => [...formas(c)].filter((f) => (f as SVGElement).style.animation);
    expect(animadas(render(<CapaTinta tinta={dosTrazos()} />).container)).toHaveLength(2);
    cleanup();
    window.matchMedia = ((q: string) => ({ matches: q.includes("reduce"), addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
    const { container } = render(<CapaTinta tinta={dosTrazos()} />);
    expect(animadas(container)).toHaveLength(0);
    expect(container.querySelector("style")).toBeNull();
  });

  it("es superficie propia, deja pasar el puntero y lo cuenta a los lectores de pantalla", () => {
    const { container } = render(<CapaTinta tinta={dosTrazos()} />);
    expect(capaDe(container).hasAttribute("data-companero")).toBe(true);
    expect(capaDe(container).style.pointerEvents).toBe("none");
    expect(container.querySelector("svg")!.getAttribute("aria-hidden")).toBe("true");
    expect(container.querySelector("[role='status']")!.textContent).toBe("Tinta en pantalla: círculo «Publicar»; flecha.");
  });

  it("se entera de los cambios y recoloca tras el scroll", () => {
    const viva = tintaViva(new ModeloTinta());
    const reubicar = vi.fn();
    const { container } = render(<CapaTinta tinta={{ ...viva, reubicar }} />);
    act(() => void viva.aplicar(orden("box", { x: 1, y: 2, w: 30, h: 40 })));
    expect(formas(container)).toHaveLength(1);
    fireEvent.scroll(window);
    expect(reubicar).toHaveBeenCalled();
  });

  it("quita el trazo cuando caduca", () => {
    vi.useFakeTimers();
    const { container } = render(<CapaTinta tinta={dosTrazos()} />);
    act(() => void vi.advanceTimersByTime(6450));
    expect((formas(container)[0].parentElement as Element & ElementCSSInlineStyle).style.opacity).toBe("0");
    act(() => void vi.advanceTimersByTime(900));
    expect(formas(container)).toHaveLength(0);
  });

  it("lo ya dibujado no veta dibujar otra vez en el mismo sitio", () => {
    const modelo = new ModeloTinta();
    modelo.aplicar(orden("box", { x: 0, y: 0, w: 100, h: 100 }));
    const { container } = render(<CapaTinta tinta={modelo} />);
    const rect = container.querySelector("rect")!;
    rect.getBoundingClientRect = () => ({ left: 0, top: 0, width: 100, height: 100 }) as DOMRect;
    expect(anclarTinta(modelo, { entradas: [] }, { w: 800, h: 700 }).aplicar(orden("label", { x: 50, y: 50, text: "Aquí" })).ok).toBe(true);
  });

  it("abre un hueco donde está el orbe", () => {
    expect(recorteOrbe({ left: 100, top: 200, width: 60, height: 60 })).toBe("radial-gradient(circle at 130px 230px, transparent 38px, black 39px)");
    expect(recorteOrbe(null)).toBeUndefined();
  });
});
