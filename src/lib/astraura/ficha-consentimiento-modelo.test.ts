import { describe, it, expect } from "vitest";
import { 
  formatearTamano, 
  huellaValida, 
  fichaConsentimiento, 
  type ModeloOfrecido, 
  type AparatoLocal 
} from "./ficha-consentimiento-modelo";

describe("formatearTamano", () => {
  it("formatea B, MB y GB", () => {
    expect(formatearTamano(0)).toBe("0 B");
    expect(formatearTamano(500)).toBe("500 B");
    expect(formatearTamano(1024 * 10)).toBe("10 KB");
    expect(formatearTamano(1024 * 1024 * 5)).toBe("5 MB");
    expect(formatearTamano(5_990_000_000)).toBe("5,58 GB");
  });

  it("lanza error con negativos o NaN", () => {
    expect(() => formatearTamano(-1)).toThrow();
    expect(() => formatearTamano(NaN)).toThrow();
  });
});

describe("huellaValida", () => {
  it("valida huellas correctas e incorrectas", () => {
    const valida = "a".repeat(64);
    expect(huellaValida(valida)).toBe(true);
    expect(huellaValida("A".repeat(64))).toBe(false); // Mayúsculas
    expect(huellaValida("a".repeat(63))).toBe(false); // Demasiado corta
    expect(huellaValida("a".repeat(63) + "g")).toBe(false); // No hex
  });
});

describe("fichaConsentimiento", () => {
  const modeloBase: ModeloOfrecido = {
    id: "m1",
    nombre: "Modelo 1",
    bytes: 5_990_000_000,
    huellaSha256: "a".repeat(64),
    ramMinimaBytes: 2_000_000_000,
    licencia: "MIT"
  };

  const aparatoBase: AparatoLocal = {
    discoLibreBytes: 20_000_000_000,
    ramLibreBytes: 4_000_000_000
  };

  it("caso que cabe", () => {
    const r = fichaConsentimiento(modeloBase, aparatoBase);
    expect(r.puedeInstalar).toBe(true);
    expect(r.texto).toContain("5,58 GB");
    expect(r.texto).toContain("MIT");
  });

  it("caso sin disco que respeta el margen", () => {
    const aparatoSinDisco = { ...aparatoBase, discoLibreBytes: 6_000_000_000 };
    const r = fichaConsentimiento(modeloBase, aparatoSinDisco);
    expect(r.puedeInstalar).toBe(false);
    expect(r.motivos).toContain("no cabe en el disco");
  });

  it("caso sin RAM", () => {
    const aparatoSinRam = { ...aparatoBase, ramLibreBytes: 1_000_000_000 };
    const r = fichaConsentimiento(modeloBase, aparatoSinRam);
    expect(r.puedeInstalar).toBe(false);
    expect(r.motivos).toContain("memoria insuficiente para ejecutarlo");
  });

  it("varios motivos a la vez en orden", () => {
    const modeloInvalido = { ...modeloBase, huellaSha256: "bad" };
    const aparatoMal = { discoLibreBytes: 100, ramLibreBytes: 100 };
    const r = fichaConsentimiento(modeloInvalido, aparatoMal);
    expect(r.motivos).toEqual(["huella no válida", "no cabe en el disco", "memoria insuficiente para ejecutarlo"]);
  });
});
