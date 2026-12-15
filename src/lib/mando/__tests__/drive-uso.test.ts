import { describe, it, expect } from "vitest";
import { explicarUsoDrive } from "../drive-uso";

describe("explicarUsoDrive", () => {
  it("debe manejar una cuota nula", () => {
    const resultado = explicarUsoDrive({ cuota: null, carpetas: [] });
    expect(resultado.resumen).toContain("No se pudo medir la cuota");
  });

  it("debe calcular el porcentaje con cuota", () => {
    const resultado = explicarUsoDrive({
      cuota: { usado: 0.8 * 1024**4, total: 2 * 1024**4 },
      carpetas: [],
    });
    expect(resultado.resumen).toBe("Usas 0,8 TB de 2 TB (40 %).");
  });
});
