// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { SYNCED_KEYS } from "@/lib/settings-sync";
import { CAPAS, CASOS, PRECIOS_EJEMPLO, acotar, costeCapa, costeCaso, normalizarCasos, type CapaId } from "../casos";
import { esOficial } from "../fase";
import { decidir, normalizarLugares, toca } from "../lugares";

beforeEach(() => localStorage.clear());

describe("casos de uso y capas de pago", () => {
  it("cada caso dice primero cómo hacerlo gratis y propone cantidades dentro de su capa", () => {
    for (const c of CASOS) {
      expect(c.gratis.length, c.id).toBeGreaterThan(10);
      for (const [id, n] of Object.entries(c.sugeridas) as [CapaId, number][]) { expect(acotar(id, n), `${c.id}.${id}`).toBe(n); expect(c.otras).not.toContain(id); }
    }
    expect(new Set(CASOS.map((c) => c.id)).size).toBe(CASOS.length);
  });

  it("sin capas es gratis; el total suma las capas y las copias dependen del almacén", () => {
    expect(costeCaso({})).toBe(0);
    expect(costeCapa("copias", { copias: 2 })).toBe(0);
    expect(costeCapa("copias", { copias: 2, almacen: 10 })).toBeCloseTo(2 * costeCapa("almacen", { almacen: 10 }));
    expect(costeCaso({ almacen: 5, ia: 100 })).toBeCloseTo(5 * PRECIOS_EJEMPLO.almacenGbMes + 100 * PRECIOS_EJEMPLO.iaMilTokens);
  });

  it("lo guardado se limpia: ni usos ni capas inventadas, ni cantidades fuera de sus límites", () => {
    expect(normalizarCasos({ respaldo: { almacen: 1e9, raro: 3, ia: "x" }, otro: { almacen: 1 } })).toEqual({ respaldo: { almacen: CAPAS.almacen.max } });
    expect(normalizarCasos("roto")).toEqual({});
  });
});

describe("dónde vive cada cosa", () => {
  it("lo elegido y los casos viajan con la cuenta", () => {
    for (const k of ["starseed.servidores.lugares.v1", "starseed.servidores.casos.v1"]) expect(SYNCED_KEYS as readonly string[]).toContain(k);
  });
  it("descarta lugares que no se entienden", () => {
    expect(normalizarLugares({ "cerebro:a": { nodoId: "a1", papel: "respaldo", x: 1 }, "cerebro:b": { papel: "respaldo" }, "otra:c": { nodoId: "a1", papel: "principal" } })).toEqual({ "cerebro:a": { nodoId: "a1", papel: "respaldo" } });
  });
  it.each([
    ["respaldo", "l", undefined, undefined, "subir"], ["respaldo", "l", "r", "l", "subir"], ["principal", "x", "x", undefined, "igual"],
    ["principal", "l", "r", "l", "bajar"], ["principal", "l", "r", "r", "subir"], ["principal", "l", "r", "b", "conflicto"], ["principal", "l", "r", undefined, "conflicto"],
  ] as const)("%s: aquí %s, allí %s, antes %s → %s", (papel, l, r, b, que) => expect(decidir(papel, l, r, b)).toBe(que));
  it("el vivo se revisa cada dos minutos, el respaldo una vez al día y un fallo espera un cuarto de hora", () => {
    const u = (ok: boolean) => ({ t: 0, ok, texto: "" });
    expect(toca("respaldo", null, 0)).toBe(true);
    expect([toca("principal", u(true), 60_000), toca("principal", u(true), 120_000)]).toEqual([false, true]);
    expect([toca("respaldo", u(true), 120_000), toca("respaldo", u(true), 86_400_000)]).toEqual([false, true]);
    expect([toca("principal", u(false), 120_000), toca("principal", u(false), 900_000)]).toEqual([false, true]);
  });
});

it("solo las versiones de prueba de la app lo tienen completo; sin versión conocida cuenta como oficial", () => {
  expect(esOficial(true, "0.6.1-prueba.92")).toBe(false);
  expect(esOficial(true, "0.6.1")).toBe(true);
  expect(esOficial(true, null)).toBe(true);
  expect(esOficial(false, null)).toBe(false);
});
