// src/lib/library/__tests__/capas-cuenta.test.ts
import { describe, it, expect } from "vitest";
import { validarManifiesto, fetchCapasCuenta, registrarCapa } from "../capas-cuenta";

describe("capas-cuenta", () => {
  it("valida manifiesto correctamente", () => {
    expect(validarManifiesto({ categorias: [] })).toBe(true);
    expect(validarManifiesto({})).toBe(false);
    expect(validarManifiesto(null)).toBe(false);
  });

  it("valida manifiesto con proyectos", () => {
    expect(validarManifiesto({ categorias: [], proyectos: [] })).toBe(true);
    expect(validarManifiesto({ categorias: [], proyectos: [1] })).toBe(true);
    expect(validarManifiesto({ categorias: [1], proyectos: [] })).toBe(true);
    expect(validarManifiesto({ categorias: [1], proyectos: [2] })).toBe(true);
  });

  it("rechaza manifiesto sin categorias", () => {
    expect(validarManifiesto({ proyectos: [] })).toBe(false);
    expect(validarManifiesto({ categorias: "no-array" })).toBe(false);
  });
});
