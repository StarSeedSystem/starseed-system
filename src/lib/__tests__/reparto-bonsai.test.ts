import { describe, it, expect } from "vitest";
import {
  REPARTO_BONSAI,
  modeloParaMemoria,
  validarReparto,
  calcularPorAparato,
  REPARTO_POR_APARATO,
  TipoAparato,
  ResultadoReparto,
  ErrorReparto,
} from "../capacidad/reparto-bonsai";

describe("reparto-bonsai", () => {
  describe("validarReparto()", () => {
    it("devuelve array vacío (sin problemas)", () => {
      expect(validarReparto()).toEqual([]);
    });
  });

  describe("modeloParaMemoria", () => {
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

  describe("calcularPorAparato", () => {
    it("servidor con 12 GB libre sugiere Ternary Bonsai 2.5 27B", () => {
      const resultado = calcularPorAparato(12, 12, "servidor");
      expect((resultado as ResultadoReparto).modeloPredeterminado).toBe("Ternary Bonsai 2.5 27B Q2_0");
      expect((resultado as ResultadoReparto).sugiereBonsai27B).toBe(true);
    });

    it("servidor con 10 GB libre exactamente en frontera sugiere 27B", () => {
      const resultado = calcularPorAparato(10, 10, "servidor");
      expect((resultado as ResultadoReparto).modeloPredeterminado).toBe("Ternary Bonsai 2.5 27B Q2_0");
      expect((resultado as ResultadoReparto).sugiereBonsai27B).toBe(true);
    });

    it("computadora con 8 GB libre da Bonsai 2 9B", () => {
      const resultado = calcularPorAparato(8, 8, "computadora");
      expect((resultado as ResultadoReparto).modeloPredeterminado).toBe("Bonsai 2 9B Q2_0");
    });

    it("computadora con 4 GB libre exactamente en frontera da 9B", () => {
      const resultado = calcularPorAparato(4, 4, "computadora");
      expect((resultado as ResultadoReparto).modeloPredeterminado).toBe("Bonsai 2 9B Q2_0");
    });

    it("computadora con 3 GB libre da Bonsai 2 4B", () => {
      const resultado = calcularPorAparato(3, 3, "computadora");
      expect((resultado as ResultadoReparto).modeloPredeterminado).toBe("Bonsai 2 4B");
    });

    it("teléfono con 2 GB libre da Bonsai 2 2B", () => {
      const resultado = calcularPorAparato(2, 2, "telefono");
      expect((resultado as ResultadoReparto).modeloPredeterminado).toBe("Bonsai 2 2B Q2_0");
    });

    it("teléfono con 1.5 GB libre da Bonsai 2 2B", () => {
      const resultado = calcularPorAparato(2, 1.5, "telefono");
      expect((resultado as ResultadoReparto).modeloPredeterminado).toBe("Bonsai 2 2B Q2_0");
    });

    it("tableta con 0.8 GB libre da Bonsai 1.7B ONNX", () => {
      const resultado = calcularPorAparato(1, 0.8, "tableta");
      expect((resultado as ResultadoReparto).modeloPredeterminado).toBe("Bonsai 1.7B ONNX");
    });

    it("web con 0.5 GB libre da Bonsai 1.7B ONNX", () => {
      const resultado = calcularPorAparato(1, 0.5, "web");
      expect((resultado as ResultadoReparto).modeloPredeterminado).toBe("Bonsai 1.7B ONNX");
    });

    it("pwa con 0.5 GB libre da Bonsai 1.7B ONNX", () => {
      const resultado = calcularPorAparato(1, 0.5, "pwa");
      expect((resultado as ResultadoReparto).modeloPredeterminado).toBe("Bonsai 1.7B ONNX");
    });

    it("devuelve error cuando la RAM libre es negativa", () => {
      const resultado = calcularPorAparato(16, -1, "servidor");
      expect((resultado as ErrorReparto).tipo).toBe("error");
      expect((resultado as ErrorReparto).mensaje).toContain("negativa");
    });

    it("devuelve error para tipo de aparato desconocido", () => {
      const resultado = calcularPorAparato(16, 16, "unknown" as TipoAparato);
      expect((resultado as ErrorReparto).tipo).toBe("error");
    });

    it("devuelve error cuando la RAM está fuera del rango del tipo", () => {
      const resultado = calcularPorAparato(1, 16, "telefono");
      expect((resultado as ErrorReparto).tipo).toBe("error");
    });
  });
});