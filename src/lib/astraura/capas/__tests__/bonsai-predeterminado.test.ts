import { describe, it, expect } from "vitest";

import {
  elegirBonsaiPredeterminado,
  tipoAparato,
  TYPE_BONSAI,
  type ModeloBonsai,
  type TipoAparato as TipoAparatoExport,
} from "../bonsai-predeterminado";

describe("elegirBonsaiPredeterminado", () => {
  describe("servidor con ≥10 GB libres", () => {
    it("predeterminado es Bonsai 2 9B", () => {
      const r = elegirBonsaiPredeterminado("servidor", 10);
      expect(r.id).toBe("bonsai2-9b-q2_0");
    });

    it("sugerencia es Ternary Bonsai 2.5 27B", () => {
      const r = elegirBonsaiPredeterminado("servidor", 10);
      expect(r.sugerencia?.id).toBe("ternary-bonsai2-5-27b-q2_0");
    });

    it("con 15 GB: sigue predeterminado 9B y sugerencia 27B", () => {
      const r = elegirBonsaiPredeterminado("servidor", 15);
      expect(r.id).toBe("bonsai2-9b-q2_0");
      expect(r.sugerencia?.id).toBe("ternary-bonsai2-5-27b-q2_0");
    });
  });

  describe("servidor con <10 GB libres", () => {
    it("con 9 GB: predeterminado 9B, sin sugerencia", () => {
      const r = elegirBonsaiPredeterminado("servidor", 9);
      expect(r.id).toBe("bonsai2-9b-q2_0");
      expect(r.sugerencia).toBeNull();
    });

    it("con 5 GB: predeterminado 9B, sin sugerencia", () => {
      const r = elegirBonsaiPredeterminado("servidor", 5);
      expect(r.id).toBe("bonsai2-9b-q2_0");
      expect(r.sugerencia).toBeNull();
    });

    it("con 1 GB: predeterminado 9B, sin sugerencia", () => {
      const r = elegirBonsaiPredeterminado("servidor", 1);
      expect(r.id).toBe("bonsai2-9b-q2_0");
      expect(r.sugerencia).toBeNull();
    });
  });

  describe("computadora con ≥4 GB libres", () => {
    it("con 10 GB: predeterminado 4B", () => {
      const r = elegirBonsaiPredeterminado("computadora", 10);
      expect(r.id).toBe("bonsai2-4b-q2_0");
    });

    it("con 7 GB: predeterminado 4B", () => {
      const r = elegirBonsaiPredeterminado("computadora", 7);
      expect(r.id).toBe("bonsai2-4b-q2_0");
    });

    it("con 4 GB: predeterminado 4B (límite inclusive)", () => {
      const r = elegirBonsaiPredeterminado("computadora", 4);
      expect(r.id).toBe("bonsai2-4b-q2_0");
    });
  });

  describe("computadora con <4 GB libres", () => {
    it("con 3,9 GB: predeterminado 2B", () => {
      const r = elegirBonsaiPredeterminado("computadora", 3.9);
      expect(r.id).toBe("bonsai2-2b-q2_0");
    });

    it("con 2 GB: predeterminado 2B", () => {
      const r = elegirBonsaiPredeterminado("computadora", 2);
      expect(r.id).toBe("bonsai2-2b-q2_0");
    });

    it("con 1 GB: predeterminado 2B", () => {
      const r = elegirBonsaiPredeterminado("computadora", 1);
      expect(r.id).toBe("bonsai2-2b-q2_0");
    });
  });

  describe("teléfono y tableta", () => {
    it("teléfono con 8 GB: predeterminado 2B", () => {
      const r = elegirBonsaiPredeterminado("telefono", 8);
      expect(r.id).toBe("bonsai2-2b-q2_0");
    });

    it("teléfono con 2 GB: predeterminado 2B", () => {
      const r = elegirBonsaiPredeterminado("telefono", 2);
      expect(r.id).toBe("bonsai2-2b-q2_0");
    });

    it("tableta con 6 GB: predeterminado 2B", () => {
      const r = elegirBonsaiPredeterminado("tableta", 6);
      expect(r.id).toBe("bonsai2-2b-q2_0");
    });

    it("tableta con 2 GB: predeterminado 2B", () => {
      const r = elegirBonsaiPredeterminado("tableta", 2);
      expect(r.id).toBe("bonsai2-2b-q2_0");
    });
  });

  describe("web/PWA", () => {
    it("con 8 GB: predeterminado 1.7B ONNX", () => {
      const r = elegirBonsaiPredeterminado("web", 8);
      expect(r.id).toBe("bonsai1-7b-onnx");
    });

    it("con 16 GB: predeterminado 1.7B ONNX", () => {
      const r = elegirBonsaiPredeterminado("web", 16);
      expect(r.id).toBe("bonsai1-7b-onnx");
    });

    it("con 0,5 GB: predeterminado 1.7B ONNX", () => {
      const r = elegirBonsaiPredeterminado("web", 0.5);
      expect(r.id).toBe("bonsai1-7b-onnx");
    });

    it("web no tiene sugerencia", () => {
      const r = elegirBonsaiPredeterminado("web", 8);
      expect(r.sugerencia).toBeNull();
    });
  });
});

describe("TYPE_BONSAI - catálogo de modelos", () => {
  it("contiene 5 modelos ordenados por tamaño descendente", () => {
    expect(TYPE_BONSAI).toHaveLength(5);
    expect(TYPE_BONSAI[0].id).toBe("ternary-bonsai2-5-27b-q2_0");
    expect(TYPE_BONSAI[0].nombre).toBe("Ternary Bonsai 2.5 27B Q2_0");
    expect(TYPE_BONSAI[0].tamanoGB).toBeCloseTo(7.67, 2);
  });

  it("el segundo modelo es Bonsai 2 9B", () => {
    expect(TYPE_BONSAI[1].id).toBe("bonsai2-9b-q2_0");
    expect(TYPE_BONSAI[1].nombre).toBe("Bonsai 2 9B Q2_0");
    expect(TYPE_BONSAI[1].tamanoGB).toBeCloseTo(2.56, 2);
  });

  it("el tercero es Bonsai 2 4B", () => {
    expect(TYPE_BONSAI[2].id).toBe("bonsai2-4b-q2_0");
    expect(TYPE_BONSAI[2].tamanoGB).toBeCloseTo(1.21, 2);
  });

  it("el cuarto es Bonsai 2 2B", () => {
    expect(TYPE_BONSAI[3].id).toBe("bonsai2-2b-q2_0");
    expect(TYPE_BONSAI[3].tamanoGB).toBeCloseTo(0.55, 2);
  });

  it("el último modelo es Bonsai 1.7B ONNX", () => {
    expect(TYPE_BONSAI[4].id).toBe("bonsai1-7b-onnx");
    expect(TYPE_BONSAI[4].nombre).toBe("Bonsai 1.7B ONNX");
    expect(TYPE_BONSAI[4].formato).toBe("ONNX");
  });
});

describe("tipoAparato - validación", () => {
  it("lanza error para tipo inválido", () => {
    expect(() => tipoAparato("invalido" as TipoAparatoExport)).toThrow(
      /tipo de aparato no válido/i
    );
  });
});

describe("elegirBonsaiPredeterminado - validación de entrada", () => {
  it("lanza error para RAM negativa", () => {
    expect(() => elegirBonsaiPredeterminado("servidor", -1)).toThrow(
      /ramLibreGB debe ser un número finito no negativo/i
    );
  });

  it("lanza error para RAM NaN", () => {
    expect(() => elegirBonsaiPredeterminado("servidor", NaN)).toThrow(
      /ramLibreGB debe ser un número finito no negativo/i
    );
  });

  it("lanza error para RAM Infinity", () => {
    expect(() => elegirBonsaiPredeterminado("servidor", Infinity)).toThrow(
      /ramLibreGB debe ser un número finito no negativo/i
    );
  });
});