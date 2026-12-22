// @vitest-environment jsdom
/**
 * FTI1221B · Tinta anclada a elementos `#N` y a la página.
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar).
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { parsearLinea, type Orden } from "../gramatica";
import { tablaDeElementos } from "../gramatica-tipos";
import { CapaTinta } from "../tinta";
import { anclarTinta } from "../tinta-anclaje";

const original = HTMLElement.prototype.getBoundingClientRect;
let scroll = 0;

/** jsdom no maqueta: `data-r="x,y,w,h"` es el rectángulo en la página; el scroll lo desplaza. */
beforeEach(() => {
  scroll = 0;
  Object.defineProperty(window, "scrollY", { configurable: true, get: () => scroll });
  window.scrollBy = ((_x: number, y: number) => { scroll += y; }) as typeof window.scrollBy;
  HTMLElement.prototype.getBoundingClientRect = function (this: HTMLElement) {
    const [x, y, w, h] = (this.getAttribute("data-r") || "0,0,0,0").split(",").map(Number);
    const top = y - scroll;
    return { x, y: top, left: x, top, width: w, height: h, right: x + w, bottom: top + h, toJSON: () => ({}) } as DOMRect;
  };
  document.body.innerHTML = `
    <input type="password" data-r="10,300,200,30">
    <button data-r="300,300,80,40">Publicar</button>
    <button data-r="500,300,80,40">Otro</button>
    <div data-companero><button data-r="600,500,60,60">Compañero</button></div>`;
});
afterEach(() => {
  HTMLElement.prototype.getBoundingClientRect = original;
  document.body.innerHTML = "";
});

const elementos = tablaDeElementos({ 1: { role: "textbox" }, 2: { role: "button" }, 3: { role: "button" }, 4: { role: "button" } }, "t1");
function orden(linea: string): Orden {
  const p = parsearLinea(linea, { ancho: 800, alto: 700, elementos });
  if (p?.tipo !== "orden") throw new Error(`no es una orden: ${linea} ${JSON.stringify(p)}`);
  return p;
}
function preparar() {
  const refs = Array.from(document.querySelectorAll<HTMLElement>("input, button"));
  const capa = new CapaTinta({ ahora: () => 0, vista: { w: 800, h: 700 } });
  const tinta = anclarTinta(capa, { entradas: refs.map((ref, i) => ({ info: { n: i + 1 }, ref })) }, { w: 800, h: 700 });
  return { tinta, refs, dibujar: (l: string) => tinta.aplicar(orden(l)) };
}
const centros = (t: ReturnType<typeof preparar>["tinta"]) => t.trazos().map((z) => z.geometria!.centro);

describe("FTI1221B · tinta anclada", () => {
  it("circle #2 sigue al botón: scroll de 100 px lo sube 100 px", () => {
    const { tinta, dibujar } = preparar();
    expect(dibujar("circle #2").ok).toBe(true);
    expect(centros(tinta)).toEqual([{ x: 340, y: 320 }]);
    window.scrollBy(0, 100);
    tinta.reubicar();
    expect(centros(tinta)).toEqual([{ x: 340, y: 220 }]);
  });

  it("un cambio de tamaño del elemento recoloca el trazo", () => {
    const { tinta, refs, dibujar } = preparar();
    dibujar("box #2");
    refs[1].setAttribute("data-r", "100,100,200,50");
    tinta.reubicar();
    expect(tinta.trazos()[0].geometria!.rect).toEqual({ x: 96, y: 96, w: 208, h: 58 });
  });

  it("un trazo con coordenadas está anclado a la página", () => {
    const { tinta, dibujar } = preparar();
    dibujar("circle 700 200 20");
    window.scrollBy(0, 100);
    tinta.reubicar();
    tinta.reubicar(); // no acumula el desplazamiento
    expect(centros(tinta)).toEqual([{ x: 700, y: 100 }]);
  });

  it("box #1 sobre una contraseña → secure_field y no se dibuja (tampoco por coordenadas)", () => {
    const { tinta, dibujar } = preparar();
    expect(dibujar("box #1")).toMatchObject({ ok: false, codigo: "secure_field" });
    expect(dibujar("circle 110 315 20")).toMatchObject({ ok: false, codigo: "secure_field" });
    expect(tinta.trazos()).toEqual([]);
  });

  it("superficie propia → off_target_element y no se dibuja", () => {
    const { tinta, dibujar } = preparar();
    expect(dibujar("highlight #4")).toMatchObject({ ok: false, codigo: "off_target_element" });
    expect(dibujar("circle 630 530 10")).toMatchObject({ ok: false, codigo: "off_target_element" });
    expect(tinta.trazos()).toEqual([]);
  });

  it("si el elemento del #N se borra o pasa a ser secreto, reubicar() quita solo su trazo", () => {
    const { tinta, refs, dibujar } = preparar();
    dibujar("circle #2");
    dibujar("circle #3");
    dibujar("circle 700 200 20");
    refs[1].remove();
    refs[2].setAttribute("aria-label", "Contraseña");
    tinta.reubicar();
    expect(centros(tinta)).toEqual([{ x: 700, y: 200 }]);
  });

  it("un #N que no está en la tabla es stale_target", () => {
    const { tinta, refs, dibujar } = preparar();
    refs[1].remove();
    expect(dibujar("circle #2")).toMatchObject({ ok: false, codigo: "stale_target" });
    expect(tinta.trazos()).toEqual([]);
  });
});
