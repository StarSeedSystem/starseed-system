import { describe, it, expect } from "vitest";
import { crearDiseno, tokensAVariablesCSS, validarContrasteAA } from "../disenos";

describe("disenos", () => {
  it("crea un diseño base con valores iniciales", () => {
    const d = crearDiseno("1", "Tema Oscuro", "tema", "alex");
    expect(d.id).toBe("1");
    expect(d.nombre).toBe("Tema Oscuro");
    expect(d.tokens.colores).toEqual({});
  });

  it("convierte tokens a variables CSS", () => {
    const d = crearDiseno("1", "Test", "tema", "alex");
    d.tokens.colores = { primary: "#000" };
    const css = tokensAVariablesCSS(d.tokens);
    expect(css).toEqual({ "--color-primary": "#000" });
  });

  it("valida contraste AA", () => {
    // Blanco sobre negro (contraste alto)
    expect(validarContrasteAA("#ffffff", "#000000")).toBe(true);
    // Negro sobre blanco (contraste alto)
    expect(validarContrasteAA("#000000", "#ffffff")).toBe(true);
    // Gris claro sobre blanco (contraste bajo)
    expect(validarContrasteAA("#aaaaaa", "#ffffff")).toBe(false);
  });
});
