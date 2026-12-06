import { describe, it, expect } from "vitest";
import { analizarVersion, compararVersiones, hayNueva } from "../comparar-versiones";

describe("analizarVersion", () => {
  it("analiza correctamente versiones estándar y con prefijo v", () => {
    expect(analizarVersion("0.5.1")).toEqual({
      mayor: 0,
      menor: 5,
      parche: 1,
      etiqueta: null,
      numeroEtiqueta: null,
    });
    expect(analizarVersion("v2.5.0")).toEqual({
      mayor: 2,
      menor: 5,
      parche: 0,
      etiqueta: null,
      numeroEtiqueta: null,
    });
  });

  it("analiza versiones con etiqueta y número", () => {
    expect(analizarVersion("0.5.1-prueba.86")).toEqual({
      mayor: 0,
      menor: 5,
      parche: 1,
      etiqueta: "prueba",
      numeroEtiqueta: 86,
    });
  });

  it("devuelve null para formatos no válidos", () => {
    expect(analizarVersion("invalida")).toBeNull();
    expect(analizarVersion("1.2")).toBeNull();
  });
});

describe("compararVersiones", () => {
  it("compara prueba.83 con prueba.86", () => {
    expect(compararVersiones("1.0.0-prueba.83", "1.0.0-prueba.86")).toBe(-1);
    expect(compararVersiones("1.0.0-prueba.86", "1.0.0-prueba.83")).toBe(1);
  });

  it("compara prueba.9 con prueba.86 numéricamente", () => {
    expect(compararVersiones("1.0.0-prueba.9", "1.0.0-prueba.86")).toBe(-1);
    expect(compararVersiones("1.0.0-prueba.86", "1.0.0-prueba.9")).toBe(1);
  });

  it("una versión con etiqueta va antes que la misma sin etiqueta", () => {
    expect(compararVersiones("1.0.0-prueba.86", "1.0.0")).toBe(-1);
    expect(compararVersiones("1.0.0", "1.0.0-prueba.86")).toBe(1);
  });

  it("maneja el prefijo v correctamente", () => {
    expect(compararVersiones("v1.0.0", "1.0.0")).toBe(0);
    expect(compararVersiones("v1.1.0", "1.0.0")).toBe(1);
  });

  it("lanza un Error en español si alguna versión no es válida", () => {
    expect(() => compararVersiones("invalida", "1.0.0")).toThrow(/no válida/);
    expect(() => compararVersiones("1.0.0", "otra")).toThrow(/no válida/);
  });
});

describe("hayNueva", () => {
  it("devuelve la mayor posterior e ignora inválidas y listas vacías", () => {
    expect(hayNueva("1.0.0", [])).toBeNull();
    expect(hayNueva("1.0.0", ["inv", "0.9.0", "1.0.1", "1.0.2"])).toBe("1.0.2");
    expect(hayNueva("1.0.0", ["inv", "0.9.0", "1.0.1", "1.0.2-prueba.86"])).toBe("1.0.2-prueba.86");
    expect(hayNueva("1.0.0-prueba.83", ["1.0.0-prueba.86", "1.0.0"])).toBe("1.0.0");
    expect(hayNueva("1.0.0", ["invalida"])).toBeNull();
  });
});
