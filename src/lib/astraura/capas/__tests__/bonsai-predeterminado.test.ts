import { describe, expect, it } from "vitest";
import {
  bonsaiPredeterminado,
  tipoModeloBonsai,
  ramMinimaRequerida,
  bonsaiInstaladoPredeterminado,
} from "../bonsai-predeterminado";
import type { Medio } from "../catalogo";

describe("bonsaiPredeterminado", () => {
  describe("para web/PWA", () => {
    it("devuelve Ternary Bonsai 1.7B ONNX para web con pocos recursos", () => {
      expect(bonsaiPredeterminado("web", 1024)).toEqual({
        modelo: "ternary-bonsai-1.7b-onnx",
        capa: "palabra",
        motivo: "Web/PWA: modelo más ligero disponible.",
      });
    });

    it("devuelve Ternary Bonsai 1.7B ONNX para pwa con RAM normal", () => {
      expect(bonsaiPredeterminado("pwa", 4096)).toEqual({
        modelo: "ternary-bonsai-1.7b-onnx",
        capa: "palabra",
        motivo: "Web/PWA: modelo más ligero disponible.",
      });
    });
  });

  describe("para nativo (computadora/servidor)", () => {
    it("devuelve Ternary Bonsai 2.5 27B para servidor con ≥10 GB libres", () => {
      expect(bonsaiPredeterminado("servidor", 12288)).toEqual({
        modelo: "ternary-bonsai2.5-27b",
        capa: "profunda",
        motivo:
          "Servidor con 10+ GB libres: Bonsai 2.5 27B (2026-11-24) como modelo principal.",
      });
    });

    it("devuelve Ternary Bonsai 2 9B para computadora con 6 GB libres", () => {
      expect(bonsaiPredeterminado("nativo", 6144)).toEqual({
        modelo: "ternary-bonsai2-9b",
        capa: "razon",
        motivo:
          "Computadora (4-10 GB): Bonsai 2 9B para razonamiento y palabra.",
      });
    });

    it("devuelve Ternary Bonsai 2 4B para computadora con 3 GB libres", () => {
      expect(bonsaiPredeterminado("nativo", 3072)).toEqual({
        modelo: "ternary-bonsai-4b",
        capa: "palabra",
        motivo:
          "Computadora (4-10 GB): Bonsai 2 4B como alternativa ligera local.",
      });
    });

    it("prioriza modelos con menos RAM cuando la disponible es escasa", () => {
      expect(bonsaiPredeterminado("nativo", 2048)).toEqual({
        modelo: "ternary-bonsai2-2b",
        capa: "palabra",
        motivo: "Computadora con RAM limitada: modelo más pequeño disponible (2B).",
      });
    });
  });

  describe("por defecto con valores extremos", () => {
    it("devuelve 1.7B ONNX para web con RAM mínima", () => {
      expect(bonsaiPredeterminado("web", 100)).toEqual({
        modelo: "ternary-bonsai-1.7b-onnx",
        capa: "palabra",
        motivo: "Web/PWA: modelo más ligero disponible.",
      });
    });

    it("devuelve 1.7B ONNX para nativo con RAM casi nula", () => {
      expect(bonsaiPredeterminado("nativo", 512)).toEqual({
        modelo: "ternary-bonsai-1.7b-onnx",
        capa: "palabra",
        motivo: "Recursos limitados: ONNX 1.7B como alternativa.",
      });
    });
  });
});

describe("tipoModeloBonsai", () => {
  it("identifica Ternary-Bonsai 27B como familia ternary", () => {
    expect(tipoModeloBonsai("ternary-bonsai2.5-27b")).toEqual("ternary");
  });

  it("identifica Bonsai 1-bit como familia bonsai", () => {
    expect(tipoModeloBonsai("bonsai-1bit-27b")).toEqual("bonsai");
  });

  it("identifica Ternary-Bonsai 4B como ternary", () => {
    expect(tipoModeloBonsai("ternary-bonsai-4b")).toEqual("ternary");
  });

  it("identifica Ternary-Bonsai 1.7B ONNX como ternary", () => {
    expect(tipoModeloBonsai("ternary-bonsai-1.7b-onnx")).toEqual("ternary");
  });

  it("devuelve null para modelo desconocido", () => {
    expect(tipoModeloBonsai("modelo-xyz")).toBeNull();
  });
});

describe("ramMinimaRequerida", () => {
  it("devuelve la RAM mínima para Ternary-Bonsai-4B", () => {
    expect(ramMinimaRequerida("ternary-bonsai-4b")).toBe(3072);
  });

  it("devuelve la RAM mínima para Ternary-Bonsai-8B", () => {
    expect(ramMinimaRequerida("ternary-bonsai-8b")).toBe(6144);
  });

  it("devuelve la RAM mínima para Ternary-Bonsai-27B", () => {
    expect(ramMinimaRequerida("ternary-bonsai2.5-27b")).toBe(8192);
  });

  it("devuelve la RAM mínima para Bonsai 1.7B ONNX", () => {
    expect(ramMinimaRequerida("ternary-bonsai-1.7b-onnx")).toBe(4096);
  });

  it("devuelve null para modelo desconocido", () => {
    expect(ramMinimaRequerida("desconocido")).toBeNull();
  });
});

describe("bonsaiInstaladoPredeterminado", () => {
  it("devuelve el modelo adecuado según medio y RAM disponible", () => {
    expect(bonsaiInstaladoPredeterminado("nativo", 12288)).toEqual({
      modelo: "ternary-bonsai2.5-27b",
      familia: "ternary",
      formatoCarga: "gguf",
    });
  });

  it("devuelve ONNX para web", () => {
    expect(bonsaiInstaladoPredeterminado("web", 4096)).toEqual({
      modelo: "ternary-bonsai-1.7b-onnx",
      familia: "ternary",
      formatoCarga: "onnx",
    });
  });

  it("devuelve información de instalación con campo adicional", () => {
    const resultado = bonsaiInstaladoPredeterminado("nativo", 16384);
    expect(resultado).toHaveProperty("modelo");
    expect(resultado).toHaveProperty("familia");
    expect(resultado).toHaveProperty("formatoCarga");
    expect(resultado.familia).toMatch(/^(ternary|bonsai)$/);
    expect(resultado.formatoCarga).toMatch(/^(gguf|onnx|mlx)$/);
  });
});