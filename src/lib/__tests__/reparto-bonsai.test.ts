import { describe, it, expect } from "vitest";
import { REPARTO_BONSAI, modeloParaMemoria, validarReparto } from "../capacidad/reparto-bonsai";

describe("reparto-bonsai", () => {
  it("validarReparto() devuelve array vacío (sin problemas)", () => {
    expect(validarReparto()).toEqual([]);
  });

  it("18 GB da el modelo 27B (Ternary Bonsai 2.5 27B Q2_0)", () => {
    const resultado = modeloParaMemoria(18);
    expect(resultado).not.toBeNull();
    expect(resultado?.modelo).toBe("Ternary Bonsai 2.5 27B Q2_0");
  });

  it("5.8 GB da el modelo 9B (Bonsai 2 9B Q2_0)", () => {
    const resultado = modeloParaMemoria(5.8);
    expect(resultado).not.toBeNull();
    expect(resultado?.modelo).toBe("Bonsai 2 9B Q2_0");
  });

  it("3 GB da el modelo 4B o 2B según el umbral declarado", () => {
    const resultado = modeloParaMemoria(3);
    expect(resultado).not.toBeNull();
    expect(["Bonsai 2 4B", "Bonsai 2 2B Q2_0"]).toContain(resultado?.modelo);
  });

  it("0.8 GB da la fila web (Bonsai 1.7B ONNX)", () => {
    const resultado = modeloParaMemoria(0.8);
    expect(resultado).not.toBeNull();
    expect(resultado?.modelo).toBe("Bonsai 1.7B ONNX");
  });

  it("modeloParaMemoria(-1) devuelve null", () => {
    expect(modeloParaMemoria(-1)).toBeNull();
  });
});