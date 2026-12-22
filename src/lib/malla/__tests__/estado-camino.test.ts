// @vitest-environment jsdom
import { createElement } from "react";
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ViaViva } from "@/lib/malla/conectores/tipos";
import { anotarMedidas, estadoCamino, FRESCA_MS, OLVIDO_MS, type MedidasCamino } from "../estado-camino";

const vivo = vi.hoisted(() => ({ vias: [] as unknown[] }));
vi.mock("@/lib/malla/conectores/registro", async (original) => ({
  ...(await original<typeof import("@/lib/malla/conectores/registro")>()),
  descubrirVias: async () => vivo.vias,
}));
import { PanelMapaVias, PanelMapaViasVivo } from "@/components/malla/panel-mapa-vias";

const T = 1_000_000_000;
const via = (id: string, extra: Partial<ViaViva["enlace"]> = {}): ViaViva =>
  ({
    conectorId: "ble",
    enlace: { id, tipo: "ble", etiqueta: id, alcanza: {}, abierto: true, sinInternet: true, admite: { mensaje: true, archivo: true, flujo: false }, ...extra },
    ficha: {},
  }) as ViaViva;
/** Dos miradas con valores distintos: la segunda es una respuesta fechada en `T`. */
const respondio = (id: string): MedidasCamino => anotarMedidas(anotarMedidas({}, [via(id, { rttMs: 20 })], T - 4000), [via(id, { rttMs: 24 })], T);

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("estadoCamino", () => {
  it("activo solo si respondió hace menos de 2 minutos; después, dudoso", () => {
    const m = respondio("a");
    const en = (ahora: number) => estadoCamino([via("a", { rttMs: 24 })], m, ahora)[0].estado;
    expect(en(T + FRESCA_MS - 1)).toBe("activo");
    expect(en(T + FRESCA_MS)).toBe("dudoso");
    expect(en(T - 1)).toBe("dudoso"); // reloj atrasado: la fecha no vale
  });

  it("sin medida nunca es activo, esté abierto o cerrado", () => {
    for (const rttMs of [undefined, null, Number.NaN, -1]) {
      for (const abierto of [true, false]) {
        const vias = [via("a", { rttMs, abierto })];
        expect(estadoCamino(vias, anotarMedidas({}, vias, T), T)[0].estado).toBe("sin-medir");
        expect(estadoCamino(vias, {}, T)[0].estado).toBe("sin-medir");
      }
    }
  });

  it("una medida sin fecha es dudosa y repetir el mismo valor no la renueva", () => {
    const vias = [via("a", { rttMs: 20 })];
    const m = anotarMedidas(anotarMedidas({}, vias, T), vias, T + 4000);
    expect(estadoCamino(vias, m, T + 4000)[0].estado).toBe("dudoso");
  });

  it("caído si se cerró o dejó de verse después de medirse, y se olvida pasado un rato", () => {
    const m = respondio("a");
    expect(estadoCamino([via("a", { rttMs: 24, abierto: false })], m, T)[0].estado).toBe("caido");
    const despues = anotarMedidas(m, [], T + 4000);
    expect(estadoCamino([], despues, T + 4000)).toMatchObject([{ id: "a", nombre: "a", estado: "caido" }]);
    expect(estadoCamino([], anotarMedidas(m, [], T + OLVIDO_MS + 1), T + OLVIDO_MS + 1)).toEqual([]);
  });

  it("marca los nodos que solo relevan y el TURN del camino, no a la radio ni a otra neurona", () => {
    const vias = [via("rele", { tipo: "rele" }), via("lora", { tipo: "lora" }), via("a"), via("b", { tipo: "cuenta", ruta: "reenviado-turn" })];
    const t = estadoCamino(vias, {}, T);
    expect(t.map((x) => x.soloRelevo)).toEqual([true, false, false, false]);
    expect(t.map((x) => x.pasaPorTurn)).toEqual([false, false, false, true]);
  });
});

describe("tramos en el Mapa de vías", () => {
  it("dice el estado con texto además del punto y nombra al que solo releva", () => {
    render(createElement(PanelMapaVias, { filas: [], tramos: estadoCamino([via("rele", { tipo: "rele" })], {}, T) }));
    const fila = screen.getByTestId("tramo-rele");
    expect(fila.textContent).toContain("Sin medir");
    expect(fila.textContent).toContain("Solo hace de relevo");
    expect(screen.getByTestId("tramo-rele-punto").className).not.toContain("emerald");
  });

  it("en vivo pasa de dudoso a activo cuando llega una medida nueva", async () => {
    vi.useFakeTimers();
    vivo.vias = [via("a", { rttMs: 20 })];
    render(createElement(PanelMapaViasVivo));
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    expect(screen.getByTestId("tramo-a").textContent).toContain("Dudoso");
    vivo.vias = [via("a", { rttMs: 24 })];
    await act(async () => { await vi.advanceTimersByTimeAsync(4000); });
    expect(screen.getByTestId("tramo-a").textContent).toContain("Activo");
  });
});
