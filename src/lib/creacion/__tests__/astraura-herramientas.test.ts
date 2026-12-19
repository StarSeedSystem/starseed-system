import { describe, it, expect } from "vitest";
import { astrauraHerramientas } from "../astraura-herramientas";

describe("astrauraHerramientas", () => {
  it("debe contener el lienzo", () => {
    expect(astrauraHerramientas.lienzo).toBeDefined();
    expect(astrauraHerramientas.lienzo.nombre).toBe("Lienzo");
  });
});
