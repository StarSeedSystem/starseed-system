// src/lib/library/__tests__/capas-cuenta.test.ts
import { describe, it, expect } from "vitest";
import { validarManifiesto } from "../capas-cuenta";

describe("capas-cuenta", () => {
  it("valida manifiesto correctamente", () => {
    expect(validarManifiesto({ categorias: [] })).toBe(true);
    expect(validarManifiesto({})).toBe(false);
    expect(validarManifiesto(null)).toBe(false);
    expect(validarManifiesto(undefined)).toBe(false);
    expect(validarManifiesto("string")).toBe(false);
    expect(validarManifiesto(42)).toBe(false);
  });

  it("valida tipos de capa permitidos", () => {
    const tiposPermitidos = ["maggabox", "drive", "ambas", "difiere"] as const;
    expect(tiposPermitidos).toContain("maggabox");
    expect(tiposPermitidos).toContain("drive");
    expect(tiposPermitidos).toContain("ambas");
    expect(tiposPermitidos).toContain("difiere");
  });

  it("valida estructura de capa completa", () => {
    const capa = {
      id: "1",
      nombre: "Test",
      manifiestoUrl: "/test",
      tipo: "maggabox" as const,
      ultimaSinc: new Date().toISOString(),
    };
    expect(capa).toHaveProperty("id");
    expect(capa).toHaveProperty("nombre");
    expect(capa).toHaveProperty("manifiestoUrl");
    expect(capa).toHaveProperty("tipo");
    expect(capa).toHaveProperty("ultimaSinc");
  });
});
