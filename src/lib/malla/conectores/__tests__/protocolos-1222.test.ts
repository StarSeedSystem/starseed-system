/** DSM1222H · HaLow, onda corta (HF) y satélite en los protocolos universales. */
import { describe, expect, it } from "vitest";
import {
  configUniversalPorDefecto,
  FamiliaProtocoloUniversal,
  FAMILIAS_VALIDAS,
  ordenarProtocolosPorTarea,
  sanearConfigUniversal,
} from "../protocolos-universales";

describe("DSM1222H · Familias halow, hf y satelite en protocolos universales", () => {
  const cfg = configUniversalPorDefecto();

  it("las tres familias existen en el tipo y en el set de válidas", () => {
    expect(FAMILIAS_VALIDAS.has("halow")).toBe(true);
    expect(FAMILIAS_VALIDAS.has("hf")).toBe(true);
    expect(FAMILIAS_VALIDAS.has("satelite")).toBe(true);
  });

  it("halow: habilitado por defecto, permite ambas capas, MTU 1500, prioridad media", () => {
    const p = cfg.protocolos.halow;
    expect(p).toBeDefined();
    expect(p.familia).toBe("halow");
    expect(p.habilitado).toBe(true);
    expect(p.permiteCapaPublica).toBe(true);
    expect(p.permiteCapaPrivada).toBe(true);
    expect(p.mtuBytes).toBe(1500);
    expect(p.rol).toBe("datos-alta-velocidad");
  });

  it("hf: deshabilitado por defecto, NO permite capa privada, MTU 200", () => {
    const p = cfg.protocolos.hf;
    expect(p).toBeDefined();
    expect(p.familia).toBe("hf");
    expect(p.habilitado).toBe(false);
    expect(p.permiteCapaPublica).toBe(true);
    expect(p.permiteCapaPrivada).toBe(false);
    expect(p.mtuBytes).toBe(200);
    expect(p.rol).toBe("control-bajo-consumo");
  });

  it("satelite: deshabilitado por defecto, permite ambas capas, MTU 340", () => {
    const p = cfg.protocolos.satelite;
    expect(p).toBeDefined();
    expect(p.familia).toBe("satelite");
    expect(p.habilitado).toBe(false);
    expect(p.permiteCapaPublica).toBe(true);
    expect(p.permiteCapaPrivada).toBe(true);
    expect(p.mtuBytes).toBe(340);
    expect(p.rol).toBe("control-bajo-consumo");
  });

  it("ordenarProtocolosPorTarea: hf no aparece en capa privada aunque esté habilitado", () => {
    const cfgHfOn = sanearConfigUniversal({
      protocolos: { hf: { id: "hf", habilitado: true } },
    });
    const ordenPrivado = ordenarProtocolosPorTarea(cfgHfOn, "senal-control", "privada").map((p) => p.id);
    expect(ordenPrivado).not.toContain("hf");
    const ordenPublico = ordenarProtocolosPorTarea(cfgHfOn, "senal-control", "publica").map((p) => p.id);
    expect(ordenPublico).toContain("hf");
  });

  it("los límites coinciden con fichas.ts (halow MTU 1500, hf MTU 200, satelite MTU 340)", () => {
    expect(cfg.protocolos.halow.mtuBytes).toBe(1500);
    expect(cfg.protocolos.hf.mtuBytes).toBe(200);
    expect(cfg.protocolos.satelite.mtuBytes).toBe(340);
  });
});
