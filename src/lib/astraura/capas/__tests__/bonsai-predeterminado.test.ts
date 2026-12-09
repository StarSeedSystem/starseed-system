import { describe, it, expect } from "vitest";
import {
  obtenerModeloPredeterminadoBonsai,
  type ModeloBonsaiPredeterminado,
} from "../bonsai-predeterminado";

describe("obtenerModeloPredeterminadoBonsai", () => {
  describe("para servidores con suficiente RAM", () => {
    it("devuelve Ternary Bonsai 2.5 27B con PTQ1_0 (Metal-CUDA) cuando hay >= 10 GB libres", () => {
      const resultado = obtenerModeloPredeterminadoBonsai({
        medio: "servidor",
        ramLibreMb: 12288,
      });
      expect(resultado.modelo).toBe("ternary-bonsai2.5-27b-ptq1");
      expect(resultado.tamanioRamGb).toBe(8);
      expect(resultado.formato).toBe("gguf");
      expect(resultado.ubicacion).toBe("local");
      expect(resultado.nota.toLowerCase()).toContain("sugerido");
    });

    it("devuelve Ternary Bonsai 2.5 27B con MLX 2-bit cuando hay >= 10 GB libres y preferencia por MLX", () => {
      const resultado = obtenerModeloPredeterminadoBonsai({
        medio: "servidor",
        ramLibreMb: 12288,
        preferencia: "mlx",
      });
      expect(resultado.modelo).toBe("ternary-bonsai2.5-27b-mlx");
      expect(resultado.tamanioRamGb).toBe(8);
      expect(resultado.formato).toBe("mlx");
    });
  });

  describe("para computadoras (4-10 GB libres)", () => {
    it("devuelve Ternary Bonsai 2 9B para 8-10 GB libres", () => {
      const resultado = obtenerModeloPredeterminadoBonsai({
        medio: "nativo",
        ramLibreMb: 9216,
      });
      expect(resultado.modelo).toBe("ternary-bonsai2-9b");
      expect(resultado.tamanioRamGb).toBe(6);
      expect(resultado.ubicacion).toBe("local");
    });

    it("devuelve Ternary Bonsai 2 4B para 4-8 GB libres", () => {
      const resultado = obtenerModeloPredeterminadoBonsai({
        medio: "nativo",
        ramLibreMb: 6144,
      });
      expect(resultado.modelo).toBe("ternary-bonsai2-4b");
      expect(resultado.tamanioRamGb).toBe(5);
    });

    it("permite 27B a distancia por la malla cuando hay 4-6 GB libres", () => {
      const resultado = obtenerModeloPredeterminadoBonsai({
        medio: "nativo",
        ramLibreMb: 5120,
      });
      expect(resultado.modelo).toBe("ternary-bonsai2.5-27b-mlx");
      expect(resultado.ubicacion).toBe("malla");
    });
  });

  describe("para móviles y dispositivos ligeros", () => {
    it("devuelve Ternary Bonsai 2 2B para Maggabox (~3 GB)", () => {
      const resultado = obtenerModeloPredeterminadoBonsai({
        medio: "nativo",
        ramLibreMb: 3072,
      });
      expect(resultado.modelo).toBe("ternary-bonsai2-2b");
      expect(resultado.tamanioRamGb).toBe(3);
      expect(resultado.ubicacion).toBe("local");
    });

    it("devuelve Ternary Bonsai 1.7B ONNX para web/PWA con poca RAM", () => {
      const resultado = obtenerModeloPredeterminadoBonsai({
        medio: "web",
        ramLibreMb: 2048,
      });
      expect(resultado.modelo).toBe("ternary-bonsai-1.7b-onnx");
      expect(resultado.ubicacion).toBe("web");
    });
  });

  describe("edge cases", () => {
    it("devuelve el más pequeño disponible (1.7B ONNX web) para menos de 2 GB libres en web", () => {
      const resultado = obtenerModeloPredeterminadoBonsai({
        medio: "web",
        ramLibreMb: 1536,
      });
      expect(resultado.modelo).toBe("ternary-bonsai-1.7b-onnx");
      expect(resultado.ubicacion).toBe("web");
    });

    it("lanza error para RAM insuficiente y medio que requiere descarga", () => {
      expect(() =>
        obtenerModeloPredeterminadoBonsai({
          medio: "nativo",
          ramLibreMb: 512,
        }),
      ).toThrow("RAM insuficiente");
    });

    it("requiere instalado cuando el modelo no está verificado", () => {
      const resultado = obtenerModeloPredeterminadoBonsai({
        medio: "servidor",
        ramLibreMb: 12288,
        requerirInstalado: true,
      });
      expect(resultado.instalado).toBe(false);
    });
  });
});