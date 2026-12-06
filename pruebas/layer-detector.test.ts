import { describe, expect, it } from "vitest";

import {
  compararVersiones,
  detectarNuevaCapa,
  type EstadoBonsai,
} from "../src/lib/capacidad/layer-detector";

describe("compararVersiones", () => {
  it("devuelve 0 cuando las versiones son iguales", () => {
    expect(compararVersiones("2.1.9", "2.1.9")).toBe(0);
  });

  it("ordena por segmentos numéricos como semver", () => {
    expect(compararVersiones("2.5.27", "2.1.9")).toBe(1);
    expect(compararVersiones("2.1.9", "2.5.27")).toBe(-1);
    expect(compararVersiones("1.7.0", "2.0.0")).toBe(-1);
  });

  it("iguala versiones de distinta longitud rellenando con ceros", () => {
    expect(compararVersiones("1.7", "1.7.0")).toBe(0);
    expect(compararVersiones("1.7.1", "1.7")).toBe(1);
    expect(compararVersiones("1", "1.0.0")).toBe(0);
  });

  it("acepta una «v» inicial sin cambiar el orden", () => {
    expect(compararVersiones("v2.5.27", "2.1.9")).toBe(1);
  });

  it("rechaza partes no numéricas y versiones vacías", () => {
    expect(() => compararVersiones("1.x.0", "1.2.0")).toThrow(/no es numérica/);
    expect(() => compararVersiones("1.2.0", "2.0.beta")).toThrow(/no es numérica/);
    expect(() => compararVersiones("", "1.0.0")).toThrow(/vacía/i);
  });
});

function estado(parcial: Partial<EstadoBonsai> = {}): EstadoBonsai {
  return {
    instalada: "2.1.9",
    disponible: "2.5.27",
    quantizacion: "PTQ1_0",
    ...parcial,
  };
}

describe("detectarNuevaCapa", () => {
  it("no sugiere nada si la versión instalada es la misma", () => {
    expect(detectarNuevaCapa(estado({ disponible: "2.1.9" }))).toEqual({
      hayNueva: false,
      quantizacionCoincide: true,
      accion: "nada",
    });
  });

  it("sugiere actualizar si hay versión nueva con la misma quantización", () => {
    expect(detectarNuevaCapa(estado())).toEqual({
      hayNueva: true,
      quantizacionCoincide: true,
      accion: "sugerir-actualizacion",
    });
  });

  it("no sugiere nada si la instalada ya es más nueva", () => {
    expect(detectarNuevaCapa(estado({ disponible: "1.7.0" }))).toEqual({
      hayNueva: false,
      quantizacionCoincide: true,
      accion: "nada",
    });
  });

  it("sugiere actualizar pero marca que la quantización cambió (exige consentimiento)", () => {
    const resultado = detectarNuevaCapa(
      estado({ quantizacion: "ONNX", quantizacionInstalada: "Q2_0" }),
    );
    expect(resultado).toEqual({
      hayNueva: true,
      quantizacionCoincide: false,
      accion: "sugerir-actualizacion",
    });
  });

  it("reconoce los tres formatos del plan 01-12", () => {
    for (const quantizacion of ["PTQ1_0", "Q2_0", "ONNX"] as const) {
      expect(detectarNuevaCapa(estado({ quantizacion })).quantizacionCoincide).toBe(true);
    }
  });

  it("propaga el rechazo si una versión no es numérica", () => {
    expect(() => detectarNuevaCapa(estado({ disponible: "2.5.rc" }))).toThrow(/no es numérica/);
  });
});
