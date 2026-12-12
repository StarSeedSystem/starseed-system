import { describe, it, expect } from "vitest";

import {
  ModeloBonsai,
  MODELOS_BONSAI,
  elegirBonsai,
  type EntradaBonsai,
  type ResultadoBonsai,
} from "../../reparto-bonsai";

describe("MODELOS_BONSAI — catálogo base", () => {
  it("contiene los cinco modelos esperados con sus propiedades", () => {
    expect(MODELOS_BONSAI).toHaveLength(5);
    for (const m of MODELOS_BONSAI) {
      expect(typeof m.id).toBe("string");
      expect(typeof m.nombre).toBe("string");
      expect(typeof m.tamanoGB).toBe("number");
      expect(["Q2_0", "PTQ1_0", "mlx-2bit", "ONNX"]).toContain(m.formato);
      expect(typeof m.local).toBe("boolean");
    }
  });

  it("incluye Bonsai 2 9B Q2_0 (2,56 GB)", () => {
    const m = MODELOS_BONSAI.find((x) => x.id === "bonsai2-9b-q2_0");
    expect(m).toBeDefined();
    expect(m!.nombre).toBe("Bonsai 2 9B Q2_0");
    expect(m!.tamanoGB).toBeCloseTo(2.56, 2);
    expect(m!.formato).toBe("Q2_0");
    expect(m!.local).toBe(true);
  });

  it("incluye Ternary Bonsai 2.5 27B Q2_0 (7,67 GB)", () => {
    const m = MODELOS_BONSAI.find((x) => x.id === "ternary-bonsai2-5-27b-q2_0");
    expect(m).toBeDefined();
    expect(m!.nombre).toBe("Ternary Bonsai 2.5 27B Q2_0");
    expect(m!.tamanoGB).toBeCloseTo(7.67, 2);
    expect(m!.formato).toBe("Q2_0");
    expect(m!.local).toBe(true);
  });

  it("incluye Bonsai 2 4B Q2_0 (1,21 GB)", () => {
    const m = MODELOS_BONSAI.find((x) => x.id === "bonsai2-4b-q2_0");
    expect(m).toBeDefined();
    expect(m!.nombre).toBe("Bonsai 2 4B Q2_0");
    expect(m!.tamanoGB).toBeCloseTo(1.21, 2);
    expect(m!.formato).toBe("Q2_0");
    expect(m!.local).toBe(true);
  });

  it("incluye Bonsai 2 2B Q2_0 (0,55 GB)", () => {
    const m = MODELOS_BONSAI.find((x) => x.id === "bonsai2-2b-q2_0");
    expect(m).toBeDefined();
    expect(m!.nombre).toBe("Bonsai 2 2B Q2_0");
    expect(m!.tamanoGB).toBeCloseTo(0.55, 2);
    expect(m!.formato).toBe("Q2_0");
    expect(m!.local).toBe(true);
  });

  it("incluye Bonsai 1.7B ONNX (~0,5 GB)", () => {
    const m = MODELOS_BONSAI.find((x) => x.id === "bonsai1-7b-onnx");
    expect(m).toBeDefined();
    expect(m!.nombre).toBe("Bonsai 1.7B ONNX");
    expect(m!.tamanoGB).toBeCloseTo(0.5, 1);
    expect(m!.formato).toBe("ONNX");
    expect(m!.local).toBe(true);
  });
});

describe("elegirBonsai — servidor (≥10 GB → 9B + sugerencia 27B)", () => {
  it("con 10 GB: predeterminado 9B, sugiere 27B", () => {
    const r = elegirBonsai({ tipo: "servidor", ramLibreGB: 10 });
    expect(r.predeterminado.id).toBe("bonsai2-9b-q2_0");
    expect(r.sugerencia?.id).toBe("ternary-bonsai2-5-27b-q2_0");
    expect(r.motivo).toContain("servidor");
    expect(r.motivo).toContain("10 GB");
  });

  it("con 15 GB: predeterminado 9B, sugiere 27B", () => {
    const r = elegirBonsai({ tipo: "servidor", ramLibreGB: 15 });
    expect(r.predeterminado.id).toBe("bonsai2-9b-q2_0");
    expect(r.sugerencia?.id).toBe("ternary-bonsai2-5-27b-q2_0");
  });

  it("con 9 GB: predeterminado 9B, sin sugerencia", () => {
    const r = elegirBonsai({ tipo: "servidor", ramLibreGB: 9 });
    expect(r.predeterminado.id).toBe("bonsai2-9b-q2_0");
    expect(r.sugerencia).toBeNull();
    expect(r.motivo).toContain("servidor");
  });

  it("con 5 GB: predeterminado 9B, sin sugerencia", () => {
    const r = elegirBonsai({ tipo: "servidor", ramLibreGB: 5 });
    expect(r.predeterminado.id).toBe("bonsai2-9b-q2_0");
    expect(r.sugerencia).toBeNull();
  });

  it("con 1 GB: predeterminado 9B, sin sugerencia", () => {
    const r = elegirBonsai({ tipo: "servidor", ramLibreGB: 1 });
    expect(r.predeterminado.id).toBe("bonsai2-9b-q2_0");
    expect(r.sugerencia).toBeNull();
  });
});

describe("elegirBonsai — computadora (4–10 GB → 4B, <4 GB → 2B)", () => {
  it("con 10 GB: predeterminado 4B", () => {
    const r = elegirBonsai({ tipo: "computadora", ramLibreGB: 10 });
    expect(r.predeterminado.id).toBe("bonsai2-4b-q2_0");
    expect(r.sugerencia).toBeNull();
    expect(r.motivo).toContain("computadora");
  });

  it("con 7 GB: predeterminado 4B", () => {
    const r = elegirBonsai({ tipo: "computadora", ramLibreGB: 7 });
    expect(r.predeterminado.id).toBe("bonsai2-4b-q2_0");
  });

  it("con 4 GB: predeterminado 4B (límite inferior inclusive)", () => {
    const r = elegirBonsai({ tipo: "computadora", ramLibreGB: 4 });
    expect(r.predeterminado.id).toBe("bonsai2-4b-q2_0");
  });

  it("con 3,9 GB: predeterminado 2B", () => {
    const r = elegirBonsai({ tipo: "computadora", ramLibreGB: 3.9 });
    expect(r.predeterminado.id).toBe("bonsai2-2b-q2_0");
  });

  it("con 2 GB: predeterminado 2B", () => {
    const r = elegirBonsai({ tipo: "computadora", ramLibreGB: 2 });
    expect(r.predeterminado.id).toBe("bonsai2-2b-q2_0");
  });

  it("con 1 GB: predeterminado 2B", () => {
    const r = elegirBonsai({ tipo: "computadora", ramLibreGB: 1 });
    expect(r.predeterminado.id).toBe("bonsai2-2b-q2_0");
  });
});

describe("elegirBonsai — teléfono (siempre 2B)", () => {
  it("con 8 GB: predeterminado 2B", () => {
    const r = elegirBonsai({ tipo: "telefono", ramLibreGB: 8 });
    expect(r.predeterminado.id).toBe("bonsai2-2b-q2_0");
    expect(r.sugerencia).toBeNull();
    expect(r.motivo).toContain("teléfono");
  });

  it("con 4 GB: predeterminado 2B", () => {
    const r = elegirBonsai({ tipo: "telefono", ramLibreGB: 4 });
    expect(r.predeterminado.id).toBe("bonsai2-2b-q2_0");
  });

  it("con 2 GB: predeterminado 2B", () => {
    const r = elegirBonsai({ tipo: "telefono", ramLibreGB: 2 });
    expect(r.predeterminado.id).toBe("bonsai2-2b-q2_0");
  });
});

describe("elegirBonsai — tableta (siempre 2B)", () => {
  it("con 6 GB: predeterminado 2B", () => {
    const r = elegirBonsai({ tipo: "tableta", ramLibreGB: 6 });
    expect(r.predeterminado.id).toBe("bonsai2-2b-q2_0");
    expect(r.sugerencia).toBeNull();
    expect(r.motivo).toContain("tableta");
  });

  it("con 3 GB: predeterminado 2B", () => {
    const r = elegirBonsai({ tipo: "tableta", ramLibreGB: 3 });
    expect(r.predeterminado.id).toBe("bonsai2-2b-q2_0");
  });
});

describe("elegirBonsai — web (siempre 1.7B ONNX)", () => {
  it("con 8 GB: predeterminado 1.7B ONNX", () => {
    const r = elegirBonsai({ tipo: "web", ramLibreGB: 8 });
    expect(r.predeterminado.id).toBe("bonsai1-7b-onnx");
    expect(r.sugerencia).toBeNull();
    expect(r.motivo).toContain("web");
  });

  it("con 16 GB: predeterminado 1.7B ONNX", () => {
    const r = elegirBonsai({ tipo: "web", ramLibreGB: 16 });
    expect(r.predeterminado.id).toBe("bonsai1-7b-onnx");
  });

  it("con 0,5 GB: predeterminado 1.7B ONNX", () => {
    const r = elegirBonsai({ tipo: "web", ramLibreGB: 0.5 });
    expect(r.predeterminado.id).toBe("bonsai1-7b-onnx");
  });
});

describe("elegirBonsai — validación de entrada", () => {
  it("ramLibreGB negativa lanza Error en español", () => {
    expect(() => elegirBonsai({ tipo: "servidor", ramLibreGB: -1 })).toThrow(
      /ramLibreGB debe ser un número finito no negativo/i
    );
  });

  it("ramLibreGB = NaN lanza Error en español", () => {
    expect(() => elegirBonsai({ tipo: "servidor", ramLibreGB: NaN })).toThrow(
      /ramLibreGB debe ser un número finito no negativo/i
    );
  });

  it("ramLibreGB = Infinity lanza Error en español", () => {
    expect(() => elegirBonsai({ tipo: "servidor", ramLibreGB: Infinity })).toThrow(
      /ramLibreGB debe ser un número finito no negativo/i
    );
  });

  it("ramLibreGB = -Infinity lanza Error en español", () => {
    expect(() => elegirBonsai({ tipo: "servidor", ramLibreGB: -Infinity })).toThrow(
      /ramLibreGB debe ser un número finito no negativo/i
    );
  });
});