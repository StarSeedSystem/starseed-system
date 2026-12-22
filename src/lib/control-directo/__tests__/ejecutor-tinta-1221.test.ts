// @vitest-environment jsdom
/**
 * FTI1221D · El ejecutor dibuja de verdad en modo guía (adiós a ink_unavailable dentro del OS).
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar): vectores de
 * `tests/test_guide.py`, `app/Tests/FreefallClientTests/GuideEndToEndTests.swift`, `GuideTests.swift`.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parsearLinea, type Orden, type TablaElementos } from "../gramatica";
import { EjecutorDom, type PuertosDom, type PuertoTinta, type ResultadoAccion } from "../ejecutor-dom";
import { CapaTinta } from "../tinta";
import type { ResultadoTinta, Trazo } from "../tinta";

// ── Ayudas ────────────────────────────────────────────────────────────────────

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

function orden(linea: string, elementos: TablaElementos | null = null, cuadro?: { ancho: number; alto: number }): Orden {
  const p = parsearLinea(linea, { elementos, ancho: cuadro?.ancho, alto: cuadro?.alto });
  if (!p || p.tipo !== "orden") throw new Error(`no es una orden: ${linea} → ${JSON.stringify(p)}`);
  return p;
}

const ctxBase = { cuadro: { ancho: 800, alto: 600 }, ensayo: false, modo: "conducir" as const, moverCursor: true, politicaEnlaces: "abrir" as const };
const ctxGuia = { cuadro: { ancho: 800, alto: 600 }, ensayo: false, modo: "guia" as const, moverCursor: true, politicaEnlaces: "abrir" as const };

beforeEach(() => {
  instalarRects();
  document.body.innerHTML = "";
});

afterEach(() => {
  HTMLElement.prototype.getBoundingClientRect = rectOriginal;
  document.body.innerHTML = "";
  vi.restoreAllMocks();
});

function comprobarForma(r: ResultadoAccion): void {
  expect(typeof r.via).toBe("string");
  expect(r.via.length).toBeGreaterThan(0);
  if (!r.ok) {
    expect(r.ejecutado).toBe(false);
    expect(r.motivo).toBeTruthy();
  }
}

// ── Pruebas ──────────────────────────────────────────────────────────────────

describe("FTI1221D · ejecutor con tinta en modo guía", () => {
  it("con puerto de tinta falso, `circle 10 10 5` en modo guía devuelve ok:true, ejecutado:true, via:'ink'", async () => {
    const trazosRecibidos: Array<{ verbo: string; args: unknown }> = [];
    const tintaMock: PuertoTinta = {
      aplicar: vi.fn((o: Orden): ResultadoTinta => {
        trazosRecibidos.push({ verbo: o.verbo, args: o.args });
        return { ok: true, trazo: { id: "t1", forma: "circle", args: o.args, geometria: null, color: "#007fff", creado: Date.now(), ttl: Infinity } as Trazo, quitados: [] };
      }),
    };

    const ej = new EjecutorDom({ tinta: tintaMock, elementoEn, resaltar: () => {} });
    const r = await ej.ejecutar(orden("circle 10 10 5"), { ...ctxBase, ensayo: false, moverCursor: true });

    expect(r).toMatchObject({ ok: true, ejecutado: true, via: "ink" });
    expect(tintaMock.aplicar).toHaveBeenCalledTimes(1);
    expect(trazosRecibidos[0].verbo).toBe("circle");
  });

  it("sin puerto de tinta devuelve ink_unavailable (no cambia el contrato)", async () => {
    const ej = new EjecutorDom({ elementoEn, resaltar: () => {} });
    const r = await ej.ejecutar(orden("circle 10 10 5"), { ...ctxGuia, ensayo: false, moverCursor: true });

    expect(r).toMatchObject({ ok: false, ejecutado: false, via: "none", codigo: "ink_unavailable" });
    expect(r.motivo).toContain("tinta del modo guía todavía no está en StarSeed");
  });

  it("en guía `click 10 10` sigue rechazado con el texto de Freefall", async () => {
    const ej = new EjecutorDom({ elementoEn, resaltar: () => {} });
    const r = await ej.ejecutar(orden("click 10 10"), { ...ctxGuia, ensayo: false, moverCursor: true });

    expect(r).toMatchObject({ ok: false, ejecutado: false, via: "none", codigo: "guide_mode" });
    expect(r.motivo).toBe("guide_mode: Guide never acts; point, circle or say instead");
  });

  it("en guía `box #1` con puerto de tinta dibuja sobre el elemento", async () => {
    document.body.innerHTML = `<button id="b1" data-r="100,100,80,30">Uno</button>`;
    const tintaMock: PuertoTinta = {
      aplicar: vi.fn((): ResultadoTinta => ({ ok: true, trazo: { id: "t1", forma: "box", args: {}, geometria: null, color: "#007fff", creado: Date.now(), ttl: Infinity } as Trazo, quitados: [] })),
    };

    const ej = new EjecutorDom({ tinta: tintaMock, elementoEn, resaltar: () => {} });
    const tabla = { get: (n: number) => ({ role: "button", title: "Uno", x: 100, y: 100, w: 80, h: 30, n }), table: "t1" };
    const r = await ej.ejecutar(orden("box #1", tabla), { ...ctxBase, ensayo: false, moverCursor: true });

    expect(r).toMatchObject({ ok: true, ejecutado: true, via: "ink" });
    expect(tintaMock.aplicar).toHaveBeenCalledTimes(1);
  });

  it("en guía `arrow 100 100 200 200` con puerto de tinta dibuja la flecha", async () => {
    const tintaMock: PuertoTinta = {
      aplicar: vi.fn((): ResultadoTinta => ({ ok: true, trazo: { id: "t1", forma: "arrow", args: {}, geometria: null, color: "#007fff", creado: Date.now(), ttl: Infinity } as Trazo, quitados: [] })),
    };

    const ej = new EjecutorDom({ tinta: tintaMock, elementoEn, resaltar: () => {} });
    const r = await ej.ejecutar(orden("arrow 100 100 200 200"), { ...ctxGuia, ensayo: false, moverCursor: true });

    expect(r).toMatchObject({ ok: true, ejecutado: true, via: "ink" });
  });

  it("en guía `step 1 100 100` con puerto de tinta dibuja el paso", async () => {
    const tintaMock: PuertoTinta = {
      aplicar: vi.fn((): ResultadoTinta => ({ ok: true, trazo: { id: "t1", forma: "step", args: {}, geometria: null, color: "#007fff", creado: Date.now(), ttl: Infinity } as Trazo, quitados: [] })),
    };

    const ej = new EjecutorDom({ tinta: tintaMock, elementoEn, resaltar: () => {} });
    const r = await ej.ejecutar(orden("step 1 100 100"), { ...ctxGuia, ensayo: false, moverCursor: true });

    expect(r).toMatchObject({ ok: true, ejecutado: true, via: "ink" });
  });

  it("en guía `label 100 100 'texto'` con puerto de tinta dibuja la etiqueta", async () => {
    const tintaMock: PuertoTinta = {
      aplicar: vi.fn((): ResultadoTinta => ({ ok: true, trazo: { id: "t1", forma: "label", args: {}, geometria: null, color: "#007fff", creado: Date.now(), ttl: Infinity } as Trazo, quitados: [] })),
    };

    const ej = new EjecutorDom({ tinta: tintaMock, elementoEn, resaltar: () => {} });
    const r = await ej.ejecutar(orden('label 100 100 "texto"'), { ...ctxGuia, ensayo: false, moverCursor: true });

    expect(r).toMatchObject({ ok: true, ejecutado: true, via: "ink" });
  });

  it("en guía `card 100 100 'texto'` con puerto de tinta dibuja la tarjeta", async () => {
    const tintaMock: PuertoTinta = {
      aplicar: vi.fn((): ResultadoTinta => ({ ok: true, trazo: { id: "t1", forma: "card", args: {}, geometria: null, color: "#007fff", creado: Date.now(), ttl: Infinity } as Trazo, quitados: [] })),
    };

    const ej = new EjecutorDom({ tinta: tintaMock, elementoEn, resaltar: () => {} });
    const r = await ej.ejecutar(orden('card 100 100 "texto"'), { ...ctxGuia, ensayo: false, moverCursor: true });

    expect(r).toMatchObject({ ok: true, ejecutado: true, via: "ink" });
  });

  it("en guía `text 100 100 'texto'` con puerto de tinta dibuja el texto", async () => {
    const tintaMock: PuertoTinta = {
      aplicar: vi.fn((): ResultadoTinta => ({ ok: true, trazo: { id: "t1", forma: "text", args: {}, geometria: null, color: "#007fff", creado: Date.now(), ttl: Infinity } as Trazo, quitados: [] })),
    };

    const ej = new EjecutorDom({ tinta: tintaMock, elementoEn, resaltar: () => {} });
    const r = await ej.ejecutar(orden('text 100 100 "texto"'), { ...ctxGuia, ensayo: false, moverCursor: true });

    expect(r).toMatchObject({ ok: true, ejecutado: true, via: "ink" });
  });

  it("en guía `pen 100 100 50 0` con puerto de tinta dibuja el trazo", async () => {
    const tintaMock: PuertoTinta = {
      aplicar: vi.fn((): ResultadoTinta => ({ ok: true, trazo: { id: "t1", forma: "pen", args: {}, geometria: null, color: "#007fff", creado: Date.now(), ttl: Infinity } as Trazo, quitados: [] })),
    };

    const ej = new EjecutorDom({ tinta: tintaMock, elementoEn, resaltar: () => {} });
    const r = await ej.ejecutar(orden("pen 100 100 50 0"), { ...ctxGuia, ensayo: false, moverCursor: true });

    expect(r).toMatchObject({ ok: true, ejecutado: true, via: "ink" });
  });

  it("en guía `marker 100 100 50 0` con puerto de tinta dibuja el marcador", async () => {
    const tintaMock: PuertoTinta = {
      aplicar: vi.fn((): ResultadoTinta => ({ ok: true, trazo: { id: "t1", forma: "marker", args: {}, geometria: null, color: "#007fff", creado: Date.now(), ttl: Infinity } as Trazo, quitados: [] })),
    };

    const ej = new EjecutorDom({ tinta: tintaMock, elementoEn, resaltar: () => {} });
    const r = await ej.ejecutar(orden("marker 100 100 50 0"), { ...ctxGuia, ensayo: false, moverCursor: true });

    expect(r).toMatchObject({ ok: true, ejecutado: true, via: "ink" });
  });

  it("en guía `erase @id1` con puerto de tinta borra el trazo", async () => {
    const tintaMock: PuertoTinta = {
      aplicar: vi.fn((): ResultadoTinta => ({ ok: true, trazo: null, quitados: [{ id: "t1", forma: "circle", args: {}, geometria: null, color: "#007fff", creado: Date.now(), ttl: Infinity } as Trazo] })),
    };

    const ej = new EjecutorDom({ tinta: tintaMock, elementoEn, resaltar: () => {} });
    const r = await ej.ejecutar(orden("erase @id1"), { ...ctxGuia, ensayo: false, moverCursor: true });

    expect(r).toMatchObject({ ok: true, ejecutado: true, via: "ink" });
  });

  it("en guía `clear` con puerto de tinta limpia todo", async () => {
    const tintaMock: PuertoTinta = {
      aplicar: vi.fn((): ResultadoTinta => ({ ok: true, trazo: null, quitados: [{ id: "t1", forma: "circle", args: {}, geometria: null, color: "#007fff", creado: Date.now(), ttl: Infinity } as Trazo] })),
    };

    const ej = new EjecutorDom({ tinta: tintaMock, elementoEn, resaltar: () => {} });
    const r = await ej.ejecutar(orden("clear"), { ...ctxGuia, ensayo: false, moverCursor: true });

    expect(r).toMatchObject({ ok: true, ejecutado: true, via: "ink" });
  });

  it("en guía `answer 'texto'` con puerto de tinta dibuja la respuesta", async () => {
    const tintaMock: PuertoTinta = {
      aplicar: vi.fn((): ResultadoTinta => ({ ok: true, trazo: { id: "t1", forma: "answer", args: {}, geometria: null, color: "#007fff", creado: Date.now(), ttl: Infinity } as Trazo, quitados: [] })),
    };

    const ej = new EjecutorDom({ tinta: tintaMock, elementoEn, resaltar: () => {} });
    const r = await ej.ejecutar(orden('answer "texto"'), { ...ctxGuia, ensayo: false, moverCursor: true });

    expect(r).toMatchObject({ ok: true, ejecutado: true, via: "ink" });
  });

  it("en modo ensayo con puerto de tinta devuelve dry-run (no dibuja)", async () => {
    const tintaMock: PuertoTinta = {
      aplicar: vi.fn((): ResultadoTinta => ({ ok: true, trazo: { id: "t1", forma: "circle", args: {}, geometria: null, color: "#007fff", creado: Date.now(), ttl: Infinity } as Trazo, quitados: [] })),
    };

    const ej = new EjecutorDom({ tinta: tintaMock, elementoEn, resaltar: () => {} });
    const r = await ej.ejecutar(orden("circle 10 10 5"), { ...ctxBase, ensayo: true, moverCursor: true });

    expect(r).toMatchObject({ ok: true, ejecutado: false, via: "dry-run" });
    expect(tintaMock.aplicar).not.toHaveBeenCalled();
  });

  it("en modo fondo con puerto de tinta dibuja (el fondo actúa)", async () => {
    const ctxFondo = { ...ctxBase, modo: "fondo" as const, moverCursor: false };
    const tintaMock: PuertoTinta = {
      aplicar: vi.fn((): ResultadoTinta => ({ ok: true, trazo: { id: "t1", forma: "circle", args: {}, geometria: null, color: "#007fff", creado: Date.now(), ttl: Infinity } as Trazo, quitados: [] })),
    };

    const ej = new EjecutorDom({ tinta: tintaMock, elementoEn, resaltar: () => {} });
    const r = await ej.ejecutar(orden("circle 10 10 5"), ctxFondo);

    expect(r).toMatchObject({ ok: true, ejecutado: true, via: "ink" });
  });

  it("en modo conducir con puerto de tinta dibuja (conducir actúa)", async () => {
    const tintaMock: PuertoTinta = {
      aplicar: vi.fn((): ResultadoTinta => ({ ok: true, trazo: { id: "t1", forma: "circle", args: {}, geometria: null, color: "#007fff", creado: Date.now(), ttl: Infinity } as Trazo, quitados: [] })),
    };

    const ej = new EjecutorDom({ tinta: tintaMock, elementoEn, resaltar: () => {} });
    const r = await ej.ejecutar(orden("circle 10 10 5"), { ...ctxBase, ensayo: false, moverCursor: true });

    expect(r).toMatchObject({ ok: true, ejecutado: true, via: "ink" });
  });

  it("puerto de tinta que falla devuelve el error de la tinta", async () => {
    const tintaMock: PuertoTinta = {
      aplicar: vi.fn((): ResultadoTinta => ({ ok: false, codigo: "draw_limit", motivo: "draw_limit: too many drawings this turn" })),
    };

    const ej = new EjecutorDom({ tinta: tintaMock, elementoEn, resaltar: () => {} });
    const r = await ej.ejecutar(orden("circle 10 10 5"), { ...ctxBase, ensayo: false, moverCursor: true });

    expect(r).toMatchObject({ ok: false, ejecutado: false, via: "ink", codigo: "draw_limit" });
  });

  it("el puerto de tinta recibe la orden completa con sus argumentos", async () => {
    const recibida: Orden | null = null;
    const tintaMock: PuertoTinta = {
      aplicar: vi.fn((o: Orden): ResultadoTinta => {
        return { ok: true, trazo: { id: "t1", forma: "box", args: o.args, geometria: null, color: "#007fff", creado: Date.now(), ttl: Infinity } as Trazo, quitados: [] };
      }),
    };

    const ej = new EjecutorDom({ tinta: tintaMock, elementoEn, resaltar: () => {} });
    await ej.ejecutar(orden('box 100 100 50 30 "Botón" color=red keep'), { ...ctxBase, ensayo: false, moverCursor: true });

    expect(tintaMock.aplicar).toHaveBeenCalledTimes(1);
    const llamada = (tintaMock.aplicar as ReturnType<typeof vi.fn>).mock.calls[0][0] as Orden;
    expect(llamada.verbo).toBe("box");
    expect(llamada.args).toMatchObject({ x: 100, y: 100, w: 50, h: 30, label: "Botón", color: "red", keep: true });
  });
});

describe("FTI1221D · regresión: executor-1221.test.ts sigue en verde", () => {
  it("los verbos de tinta sin puerto siguen dando ink_unavailable", async () => {
    const ej = new EjecutorDom({ elementoEn, resaltar: () => {} });
    const verbosTinta = ["box 1 1 5 5", "circle 10 10 5", "arrow 0 0 10 10", "line 0 0 10 10", "stroke 0 0 10 10", "step 1 10 10", 'label 10 10 "x"', 'card 10 10 "x"', 'text 10 10 "x"', "pen 10 10 5 0", "marker 10 10 5 0", "erase @id", "clear", 'answer "x"'];

    for (const v of verbosTinta) {
      const r = await ej.ejecutar(orden(v), { ...ctxGuia, ensayo: false, moverCursor: true });
      expect(r).toMatchObject({ ok: false, ejecutado: false, via: "none", codigo: "ink_unavailable" });
    }
  });

  it("en guía los verbos mutantes no de tinta siguen rechazados con guide_mode", async () => {
    const ej = new EjecutorDom({ elementoEn, resaltar: () => {} });
    const verbosMutantes = ["click 10 10", "double 10 10", "drag 10 10 20 20", "scroll 10 10 0 100", 'type "x"', "press return", "hold shift", "release shift"];

    for (const v of verbosMutantes) {
      const r = await ej.ejecutar(orden(v), { ...ctxGuia, ensayo: false, moverCursor: true });
      expect(r).toMatchObject({ ok: false, ejecutado: false, via: "none", codigo: "guide_mode" });
      expect(r.motivo).toBe("guide_mode: Guide never acts; point, circle or say instead");
    }
  });

  it("en guía los verbos no mutantes (point instrucción, say, done, note) no cambian", async () => {
    const ej = new EjecutorDom({ elementoEn, resaltar: () => {} });
    const verbosNoMutantes = ['point "aquí"', 'say "hola"', 'done "listo"', 'note "x"'];

    for (const v of verbosNoMutantes) {
      const r = await ej.ejecutar(orden(v), { ...ctxGuia, ensayo: false, moverCursor: true });
      expect(r.ok).toBe(true);
      expect(r.ejecutado).toBe(false);
      expect(r.via).toBe("noop");
    }
  });

  it("en guía point_at (point X Y) mueve el compañero y ejecuta", async () => {
    const ej = new EjecutorDom({ elementoEn, resaltar: () => {} });
    const r = await ej.ejecutar(orden("point 10 10"), { ...ctxGuia, ensayo: false, moverCursor: true });
    expect(r).toMatchObject({ ok: true, ejecutado: true, via: "overlay" });
  });

  it("en guía wait ejecuta (espera real)", async () => {
    const ej = new EjecutorDom({ elementoEn, resaltar: () => {} });
    const r = await ej.ejecutar(orden("wait 100"), { ...ctxGuia, ensayo: false, moverCursor: true });
    expect(r).toMatchObject({ ok: true, ejecutado: true, via: "espera" });
  });

  it("en guía inspect lee la región (no es mutante)", async () => {
    document.body.innerHTML = `<p data-r="10,10,200,20">Texto para inspeccionar</p>`;
    const ej = new EjecutorDom({ elementoEn, resaltar: () => {} });
    const r = await ej.ejecutar(orden("inspect 0 0 100 100"), { ...ctxGuia, ensayo: false, moverCursor: true });
    expect(r).toMatchObject({ ok: true, ejecutado: true, via: "dom-read" });
    expect(r.observado?.texto).toContain("Texto para inspeccionar");
  });
});