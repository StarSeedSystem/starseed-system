// src/lib/library/__tests__/capas-cuenta.test.ts
import { describe, it, expect } from "vitest";
import { validarManifiesto } from "../capas-cuenta";

describe("capas-cuenta", () => {
  it("valida manifiesto correctamente", () => {
    expect(validarManifiesto({ categorias: [] })).toBe(true);
    expect(validarManifiesto({})).toBe(false);
    expect(validarManifiesto(null)).toBe(false);
  });
});
