// @vitest-environment jsdom
/**
 * FTI1221D · El ejecutor dibuja de verdad en modo guía (adiós a ink_unavailable dentro del OS).
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar):
 * vectores de `tests/test_guide.py` y `GuideTests.swift` / `GuideEndToEndTests.swift`.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parsearLinea, type Orden, type TablaElementos } from "../gramatica";
import { EjecutorDom, type PuertosDom, type ResultadoAccion } from "../ejecutor-dom";
import { EjecutorControl, type ContextoEjecucion, type PuertosEjecucion } from "../ejecutor";
import { CapaTinta } from "../tinta";

const rectOriginal = HTMLElement.prototype.getBoundingClientRect;

function instalarRects(): void {
  HTMLElement.prototype.getBoundingClientRect = function (this: HTMLElement) {
    const d = (this.getAttribute("data-r") || "0,0,0,0").split(",").map(Number);
    const [x, y, w, h] = d;
    return { x, y, left: x, top: y, width: w, height: h, right: x + w, bottom: y + h, toJSON: () => ({}) } as DOMRect;
  };
}

function elementoEn(x: number, y: number): Element | null {
  let mejor: Element | null = null;
  let area = Infinity;
  for (const el of Array.from(document.querySelectorAll("[data-r]"))) {
    const [ex, ey, w, h] = (el.getAttribute("data-r") as string).split(",").map(Number);
    if (x >= ex && x < ex + w && y >= ey && y < ey + h && w * h < area) {
      mejor = el;
      area = w * h;
    }
  }
  return mejor;
}

function mausbotOk() {
  return { puedeActuar: vi.fn(async () => ({ ok: true, requiereConfirmacion: false })), anunciarAccion: vi.fn() };
}

function linea(texto: string, elementos: TablaElementos | null = null, cuadro?: { ancho: number; alto: number }): Orden {
  const p = parsearLinea(texto, { elementos, ancho: cuadro?.ancho, alto: cuadro?.alto });
  if (!p || p.tipo !== "orden") throw new Error(`no es una orden: ${texto} → ${JSON.stringify(p)}`);
  return p;
}

const cuadro = { ancho: 800, alto: 600 };
const ctxGuia: ContextoEjecucion = { destino: "os", modo: "guia", nivelDestino: "controlar", dispositivoId: "d1", cuadro };

beforeEach(() => {
  instalarRects();
  document.body.innerHTML = "";
});

afterEach(() => {
  HTMLElement.prototype.getBoundingClientRect = rectOriginal;
  document.body.innerHTML = "";
  vi.restoreAllMocks();
});

describe("FTI1221D · ejecutor con puerto de tinta", () => {
  it("con puerto de tinta falso, circle 10 10 5 en modo guía devuelve ok:true, ejecutado:true, via:ink", async () => {
    const aplicada: Array<{ orden: Orden; rectDe?: (n: number) => { x: number; y: number; w: number; h: number } | null }> = [];
    const tintaMock = {
      aplicar: vi.fn(async (orden: Orden, rectDe?: (n: number) => { x: number; y: number; w: number; h: number } | null) => {
        aplicada.push({ orden, rectDe });
        return { ok: true, trazo: { id: "t1", forma: "circle", args: orden.args, geometria: null, color: "#007fff", creado: Date.now(), ttl: Infinity }, quitados: [] };
      }),
    };
    const puertos: PuertosDom = { elementoEn, tinta: tintaMock as any };
    const ej = new EjecutorDom(puertos);
    const r = await ej.ejecutar(linea("circle 10 10 5", null, cuadro), { ensayo: false, cuadro });
    expect(r).toMatchObject({ ok: true, ejecutado: true, via: "ink" });
    expect(tintaMock.aplicar).toHaveBeenCalledTimes(1);
  });

  it("sin puerto de tinta devuelve ink_unavailable (no cambia el contrato)", async () => {
    const puertos: PuertosDom = { elementoEn };
    const ej = new EjecutorDom(puertos);
    const r = await ej.ejecutar(linea("circle 10 10 5", null, cuadro), { ensayo: false, cuadro });
    expect(r).toMatchObject({ ok: false, ejecutado: false, via: "none", codigo: "ink_unavailable" });
  });

  it("en guía, click en un botón sigue rechazado con el texto de Freefall", async () => {
    document.body.innerHTML = `<button id="b" data-r="10,10,80,30">Uno</button>`;
    const puertos: PuertosEjecucion = { mausbot: mausbotOk(), dom: { elementoEn } };
    const ej = new EjecutorControl(ctxGuia, puertos);
    const r = await ej.ejecutar(linea("click 20 20", null, cuadro));
    expect(r).toMatchObject({ ok: false, codigo: "guide_mode", motivo: expect.stringContaining("Guide never acts; point, circle or say instead") });
  });

  it("en guía con puerto de tinta, click en un botón sigue rechazado (la tinta no habilita actuar)", async () => {
    document.body.innerHTML = `<button id="b" data-r="10,10,80,30">Uno</button>`;
    const tintaMock = { aplicar: vi.fn() };
    const puertos: PuertosEjecucion = { mausbot: mausbotOk(), dom: { elementoEn, tinta: tintaMock as any } };
    const ej = new EjecutorControl(ctxGuia, puertos);
    const r = await ej.ejecutar(linea("click 20 20", null, cuadro));
    expect(r).toMatchObject({ ok: false, codigo: "guide_mode" });
    expect(tintaMock.aplicar).not.toHaveBeenCalled();
  });
});

describe("FTI1221D · regresión · ejecutor-1221.test.ts sigue en verde", () => {
  it("ensayo sigue devolviendo dry-run", async () => {
    document.body.innerHTML = `<button id="b" data-r="10,10,80,30">Uno</button>`;
    const puertos: PuertosDom = { elementoEn };
    const ej = new EjecutorDom(puertos);
    const r = await ej.ejecutar(linea("click 20 20", null, cuadro), { ensayo: true, cuadro });
    expect(r).toMatchObject({ ok: true, ejecutado: false, via: "dry-run" });
  });

  it("say/done/point sin entrada de pantalla siguen noop", async () => {
    const puertos: PuertosDom = { elementoEn };
    const ej = new EjecutorDom(puertos);
    for (const l of ['say "hola"', 'done "listo"', 'point "aquí"']) {
      const r = await ej.ejecutar(linea(l, null, cuadro), { cuadro });
      expect(r).toMatchObject({ ok: true, ejecutado: false, via: "noop" });
    }
  });
});