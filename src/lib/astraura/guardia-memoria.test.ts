import { describe, it, expect } from "vitest";
import { puedeCargar, MARGEN_DEFECTO, tipoEstado } from "@/lib/astraura/guardia-memoria";

describe("guardia-memoria · puedeCargar", () => {
  const defaults = { totalGb: 16, libreGb: 8, intercambioUsadoGb: 2, intercambioTotalGb: 16 };

  it("A1: 5,8 GB libres y modelo 2,56 GB cabe con margen", () => {
    const estado: tipoEstado = { totalGb: 16, libreGb: 5.8, intercambioUsadoGb: 2, intercambioTotalGb: 16 };
    const r = puedeCargar(estado, 2.56);
    expect(r.permitido).toBe(true);
    expect(r.razon).toBe("cabe");
    expect(r.libreTrasCargaGb).toBeCloseTo(3.24, 2);
  });

  it("Mac con intercambio lleno (>90 %) retorna intercambio-lleno", () => {
    const estado: tipoEstado = { totalGb: 8, libreGb: 2, intercambioUsadoGb: 12, intercambioTotalGb: 12 };
    const r = puedeCargar(estado, 2);
    expect(r.permitido).toBe(false);
    expect(r.razon).toBe("intercambio-lleno");
  });

  it("Maggabox: 1 GB libre y modelo 0,55 GB da sin-margen (0,45 < 1,5)", () => {
    const estado: tipoEstado = { totalGb: 4, libreGb: 1, intercambioUsadoGb: 1, intercambioTotalGb: 4 };
    const r = puedeCargar(estado, 0.55);
    expect(r.permitido).toBe(false);
    expect(r.razon).toBe("sin-margen");
    expect(r.libreTrasCargaGb).toBeCloseTo(0.45, 2);
  });

  it("Borde exacto del margen: libre - modelo === margen da cabe (no <)", () => {
    const estado: tipoEstado = { totalGb: 4, libreGb: 3, intercambioUsadoGb: 1, intercambioTotalGb: 4 };
    const r = puedeCargar(estado, 1.5);
    expect(r.permitido).toBe(true);
    expect(r.razon).toBe("cabe");
    expect(r.libreTrasCargaGb).toBeCloseTo(1.5, 2);
  });

  it("Entradas inválidas (negativas o no finitas) dan entrada-invalida", () => {
    expect(puedeCargar({ totalGb: -1, libreGb: 5, intercambioUsadoGb: 1, intercambioTotalGb: 8 }, 1))
      .toEqual({ permitido: false, libreTrasCargaGb: 0, razon: "entrada-invalida" });
    expect(puedeCargar({ totalGb: 16, libreGb: 5, intercambioUsadoGb: 1, intercambioTotalGb: 8 }, NaN))
      .toEqual({ permitido: false, libreTrasCargaGb: 0, razon: "entrada-invalida" });
    expect(puedeCargar({ totalGb: 16, libreGb: 5, intercambioUsadoGb: 1, intercambioTotalGb: 8 }, Infinity))
      .toEqual({ permitido: false, libreTrasCargaGb: 0, razon: "entrada-invalida" });
  });

  it("Margen por defecto es 1,5 GB", () => {
    expect(MARGEN_DEFECTO).toBe(1.5);
  });
});