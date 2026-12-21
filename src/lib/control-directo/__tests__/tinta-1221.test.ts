/**
 * FTI1221A · Tinta del modo guía: modelo puro de trazos, geometría y límites.
 * Vectores adaptados de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar):
 * tests/test_draw.py, tests/test_drive_signature_and_stroke_limit.py.
 *
 * Atribución: todo archivo queporte lógica o vectores de Freefall lleva en la cabecera
 * «Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar)».
 */

import { beforeEach, describe, it, expect } from "vitest";
import { capaTinta } from "../tinta";
import { parsearLinea } from "../gramatica";

const W = 800;
const H = 600;

function makeOrden(verbo: string, raw: string) {
  const p = parsearLinea(raw, { ancho: W, alto: H, espacio: "norm1000" });
  if (!p || p.tipo !== "orden") throw new Error(`Expected order for ${raw}: ${JSON.stringify(p)}`);
  return p;
}

beforeEach(() => {
  ;(capaTinta as any).trazos = [];
  ;(capaTinta as any).idCounter = 0;
});

describe("FTI1221A · tinta · capa de trazos", () => {
  it("circle 500 300 80 da un círculo con centro y radio en píxeles del viewport", () => {
    const p = makeOrden("circle", "circle 500 300 80");
    const resultado = capaTinta.aplicar(p, () => ({ x: 0, y: 0, w: W, h: H }));

    expect(resultado.tipo).toBe("ok");
    const trazo = resultado.trazo;
    expect(trazo).toBeDefined();
    expect(trazo.verbo).toBe("circle");
    expect(trazo.args.x).toBe(500);
    expect(trazo.args.y).toBe(300);
    expect(trazo.args.r).toBe(80);
    expect(trazo.id).toMatch(/^trazo-\d+$/);
    expect(trazo.ttl).toBeDefined();
  });

  it("arrow 100 100 400 300 da una flecha con punta en (400,300)", () => {
    const p = makeOrden("arrow", "arrow 100 100 400 300");
    const resultado = capaTinta.aplicar(p, () => ({ x: 0, y: 0, w: W, h: H }));

    expect(resultado.tipo).toBe("ok");
    const trazo = resultado.trazo;
    expect(trazo).toBeDefined();
    expect(trazo.verbo).toBe("arrow");
    expect(trazo.args.x1).toBe(100);
    expect(trazo.args.y1).toBe(100);
    expect(trazo.args.x2).toBe(400);
    expect(trazo.args.y2).toBe(300);
    expect(trazo.id).toMatch(/^trazo-\d+$/);
  });

  it("el trazo número MAX_TRAZOS_POR_TURNO + 1 devuelve draw_limit y no se añade", () => {
    const verbos: string[] = ["circle", "arrow", "box", "ellipse", "line", "stroke"];
    for (const verbo of verbos) {
      const raw = verbo === "circle"
        ? "circle 100 100 50"
        : verbo === "arrow"
          ? "arrow 100 100 200 200"
          : verbo === "box"
            ? "box 10 10 40 20"
            : verbo === "ellipse"
              ? "ellipse 20 20 30 40"
              : verbo === "line"
                ? "line 0 0 100 50"
                : "stroke 1 1 10 10 20 20";
      const p = makeOrden(verbo, raw);
      const resultado = capaTinta.aplicar(p, () => ({ x: 0, y: 0, w: W, h: H }));
      expect(resultado.tipo).not.toBe("draw_limit");
    }

    const p7 = makeOrden("circle", "circle 100 100 50");
    const resultado7 = capaTinta.aplicar(p7, () => ({ x: 0, y: 0, w: W, h: H }));
    expect(resultado7.tipo).toBe("draw_limit");
  });

  it("clear deja trazos() vacío", () => {
    const p = makeOrden("circle", "circle 100 100 50");
    capaTinta.aplicar(p, () => ({ x: 0, y: 0, w: W, h: H }));

    const pClear = makeOrden("clear", "clear");
    const resultado = capaTinta.aplicar(pClear, () => ({ x: 0, y: 0, w: W, h: H }));

    expect(resultado.tipo).toBe("clear");
    expect(capaTinta.obtenerTrazos().length).toBe(0);
  });

  it("erase quita solo el último trazo", () => {
    const p1 = makeOrden("circle", "circle 100 100 50");
    capaTinta.aplicar(p1, () => ({ x: 0, y: 0, w: W, h: H }));

    const p2 = makeOrden("arrow", "arrow 200 200 300 300");
    capaTinta.aplicar(p2, () => ({ x: 0, y: 0, w: W, h: H }));

    const pErase = makeOrden("erase", "erase 0 0 10 10");
    const resultado = capaTinta.aplicar(pErase, () => ({ x: 0, y: 0, w: W, h: H }));

    expect(resultado.tipo).toBe("erase");
    const trazosRestantes = capaTinta.obtenerTrazos();
    expect(trazosRestantes.length).toBe(1);
    expect(trazosRestantes[0].verbo).toBe("circle");
  });

  it("vectores de test_draw.py se traducen correctamente (dentro del presupuesto)", () => {
    const casos: [string, string][] = [
      ["circle 100 100 30", "circle"],
      ["arrow 0 0 50 50", "arrow"],
      ["box 10 10 40 20", "box"],
      ["ellipse 20 20 30 40", "ellipse"],
      ["line 0 0 100 50", "line"],
      ["stroke 1 1 10 10 20 20", "stroke"],
    ];

    for (const [raw, expectedVerbo] of casos) {
      const p = makeOrden(raw, raw);
      const resultado = capaTinta.aplicar(p, () => ({ x: 0, y: 0, w: W, h: H }));
      expect(resultado.tipo).toBe("ok");
      expect(resultado.trazo.verbo).toBe(expectedVerbo);
    }
  });
});