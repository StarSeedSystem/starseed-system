import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dibujarCampo, RADIO_MINIMO_PX, crearCapaAlcance } from "../capa-alcance";
import type { LeafletNS } from "@/lib/map/leaflet-loader";

type Oyente = () => void;

function montar(oculta: boolean) {
  const cuadros: Array<() => void> = [];
  const oyentes: Oyente[] = [];
  const doc = {
    hidden: oculta,
    addEventListener: (_: string, f: Oyente) => { oyentes.push(f); },
    removeEventListener: (_: string, f: Oyente) => { const i = oyentes.indexOf(f); if (i >= 0) oyentes.splice(i, 1); },
  };
  const raf = vi.fn((f: () => void) => { cuadros.push(f); return cuadros.length; });
  vi.stubGlobal("document", doc);
  vi.stubGlobal("window", { devicePixelRatio: 1 });
  vi.stubGlobal("requestAnimationFrame", raf);
  vi.stubGlobal("cancelAnimationFrame", vi.fn());
  const canvas = { setAttribute: vi.fn(), style: {}, remove: vi.fn(), getContext: () => null, width: 0, height: 0 };
  const pane = { style: {}, remove: vi.fn() };
  const manejadores: Oyente[] = [];
  const map = {
    getPane: () => pane,
    createPane: () => pane,
    on: (_: string, f: Oyente) => { manejadores.push(f); },
    off: vi.fn(),
    getSize: () => ({ x: 10, y: 10 }),
    containerPointToLayerPoint: () => ({ x: 0, y: 0 }),
    getZoom: () => 10,
  };
  const L = { DomUtil: { create: () => canvas, setPosition: vi.fn() } } as unknown as LeafletNS;
  return { raf, cuadros, doc, oyentes, manejadores, map, L };
}

function ctxFalso() {
  const llamadas: string[] = [];
  const arcos: number[] = [];
  const g = { addColorStop: () => undefined };
  const ctx: any = new Proxy({ lineDash: [] as number[] }, {
    get: (t: any, k: string) => {
      if (k === "createRadialGradient") return () => g;
      if (k === "arc") return (_x: number, _y: number, r: number) => { arcos.push(r); llamadas.push("arc"); };
      if (k === "setLineDash") return (d: number[]) => { t.lineDash = d; llamadas.push(`dash:${d.length}`); };
      if (k in t) return t[k];
      return (..._a: unknown[]) => { llamadas.push(k); };
    },
    set: (t: any, k: string, v: unknown) => { t[k] = v; return true; },
  });
  return { ctx, llamadas, arcos };
}

describe("dibujarCampo: el alcance estimado se ve rayado y con borde discontinuo", () => {
  it("rellena, raya dentro del círculo (clip) y cierra con un borde discontinuo", () => {
    const { ctx, llamadas, arcos } = ctxFalso();
    dibujarCampo(ctx, 100, 100, 60, "#3b82f6", 400, 300);
    expect(llamadas).toContain("fill");
    expect(llamadas).toContain("clip");
    expect(llamadas.filter((l) => l === "lineTo").length).toBeGreaterThan(5);
    expect(llamadas).toContain("dash:2");
    expect(arcos.every((r) => r === 60)).toBe(true);
  });
  it("un alcance diminuto no desaparece: queda un mínimo visible; uno enorme no recorre rayas fuera de pantalla", () => {
    const a = ctxFalso();
    dibujarCampo(a.ctx, 10, 10, 0.2, "#14b8a6", 400, 300);
    expect(a.arcos[0]).toBe(RADIO_MINIMO_PX);
    const b = ctxFalso();
    dibujarCampo(b.ctx, 200, 150, 1_000_000, "#f59e0b", 400, 300);
    expect(b.llamadas.filter((l) => l === "lineTo").length).toBeLessThan(200);
  });
});

describe("capa-alcance · ritmo de cuadros", () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it("con la página oculta no pide ningún cuadro; al volver pinta una vez", () => {
    const m = montar(true);
    const capa = crearCapaAlcance(m.L, m.map, "t", 1);
    m.manejadores.forEach((f) => f());
    capa.poner([]);
    vi.advanceTimersByTime(5000);
    expect(m.raf).not.toHaveBeenCalled();
    m.doc.hidden = false;
    m.oyentes.forEach((f) => f());
    expect(m.raf).toHaveBeenCalledTimes(1);
  });
});
