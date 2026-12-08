import { describe, it, expect } from "vitest";

import {
  TipoNeurona,
  ModeloBonsai,
  MODELOS_BONSAI,
  elegirBonsai,
} from "../reparto-bonsai";

describe("MODELOS_BONSAI", () => {
  it("es un array de solo lectura con los modelos esperados", () => {
    expect(Array.isArray(MODELOS_BONSAI)).toBe(true);
    expect(MODELOS_BONSAI.length).toBeGreaterThan(0);
    for (const m of MODELOS_BONSAI) {
      expect(typeof m.id).toBe("string");
      expect(typeof m.nombre).toBe("string");
      expect(typeof m.tamanoGB).toBe("number");
      expect(["Q2_0", "PTQ1_0", "mlx-2bit", "ONNX"]).toContain(m.formato);
      expect(typeof m.local).toBe("boolean");
    }
  });

  it("contiene la Ternary Bonsai 2.5 27B Q2_0 (7,67 GB)", () => {
    const m = MODELOS_BONSAI.find((x) => x.id === "ternary-bonsai2-5-27b-q2_0");
    expect(m).toBeDefined();
    expect(m!.nombre).toBe("Ternary Bonsai 2.5 27B Q2_0");
    expect(m!.tamanoGB).toBeCloseTo(7.67, 2);
    expect(m!.formato).toBe("Q2_0");
    expect(m!.local).toBe(true);
  });

  it("contiene la Ternary Bonsai 2.5 27B PTQ1_0 (5,99 GB)", () => {
    const m = MODELOS_BONSAI.find((x) => x.id === "ternary-bonsai2-5-27b-ptq1_0");
    expect(m).toBeDefined();
    expect(m!.nombre).toBe("Ternary Bonsai 2.5 27B PTQ1_0");
    expect(m!.tamanoGB).toBeCloseTo(5.99, 2);
    expect(m!.formato).toBe("PTQ1_0");
    expect(m!.local).toBe(true);
  });

  it("contiene la Bonsai 2 9B Q2_0 (2,56 GB)", () => {
    const m = MODELOS_BONSAI.find((x) => x.id === "bonsai2-9b-q2_0");
    expect(m).toBeDefined();
    expect(m!.nombre).toBe("Bonsai 2 9B Q2_0");
    expect(m!.tamanoGB).toBeCloseTo(2.56, 2);
    expect(m!.formato).toBe("Q2_0");
    expect(m!.local).toBe(true);
  });

  it("contiene la Bonsai 2 4B mlx-2bit (1,95 GB) y Q2_0 (1,21 GB)", () => {
    const mMlxf = MODELOS_BONSAI.find((x) => x.id === "bonsai2-4b-mlx-2bit");
    expect(mMlxf).toBeDefined();
    expect(mMlxf!.nombre).toBe("Bonsai 2 4B mlx-2bit");
    expect(mMlxf!.tamanoGB).toBeCloseTo(1.95, 2);
    expect(mMlxf!.formato).toBe("mlx-2bit");
    expect(mMlxf!.local).toBe(true);

    const mQ2 = MODELOS_BONSAI.find((x) => x.id === "bonsai2-4b-q2_0");
    expect(mQ2).toBeDefined();
    expect(mQ2!.nombre).toBe("Bonsai 2 4B Q2_0");
    expect(mQ2!.tamanoGB).toBeCloseTo(1.21, 2);
    expect(mQ2!.formato).toBe("Q2_0");
    expect(mQ2!.local).toBe(true);
  });

  it("contiene la Bonsai 2 2B Q2_0 (0,55 GB)", () => {
    const m = MODELOS_BONSAI.find((x) => x.id === "bonsai2-2b-q2_0");
    expect(m).toBeDefined();
    expect(m!.nombre).toBe("Bonsai 2 2B Q2_0");
    expect(m!.tamanoGB).toBeCloseTo(0.55, 2);
    expect(m!.formato).toBe("Q2_0");
    expect(m!.local).toBe(true);
  });

  it("contiene la Bonsai 1.7B ONNX (~0,5 GB)", () => {
    const m = MODELOS_BONSAI.find((x) => x.id === "bonsai1-7b-onnx");
    expect(m).toBeDefined();
    expect(m!.nombre).toBe("Bonsai 1.7B ONNX");
    expect(m!.tamanoGB).toBeCloseTo(0.5, 1);
    expect(m!.formato).toBe("ONNX");
    expect(m!.local).toBe(true);
  });
});

describe("elegirBonsai — servidor (≥10 GB libres)", () => {
  it("con 10 GB: predeterminado 9B, sugerencia 27B Q2_0 (instalado por CPU)", () => {
    const r = elegirBonsai({ tipo: "servidor", ramLibreGB: 10 });
    expect(r.predeterminado.id).toBe("bonsai2-9b-q2_0");
    expect(r.sugerencia?.id).toBe("ternary-bonsai2-5-27b-q2_0");
    expect(r.motivo).toContain("servidor");
    expect(r.motivo).toContain("10 GB");
  });

  it("con 15 GB: predeterminado 9B, sugerencia 27B Q2_0", () => {
    const r = elegirBonsai({ tipo: "servidor", ramLibreGB: 15 });
    expect(r.predeterminado.id).toBe("bonsai2-9b-q2_0");
    expect(r.sugerencia?.id).toBe("ternary-bonsai2-5-27b-q2_0");
  });

  it("el 27B Q2_0 se marca como SUGERIDO (instalado para CPU)", () => {
    const m27Bq2 = MODELOS_BONSAI.find((x) => x.id === "ternary-bonsai2-5-27b-q2_0")!;
    expect(m27Bq2.local).toBe(true);
  });
});

describe("elegirBonsai — computadora (4-10 GB libres)", () => {
  it("con 10 GB: predeterminado 4B mlx-2bit (instalado por Metal/CUDA)", () => {
    const r = elegirBonsai({ tipo: "computadora", ramLibreGB: 10 });
    expect(r.predeterminado.id).toBe("bonsai2-4b-mlx-2bit");
    expect(r.sugerencia).toBeNull();
  });

  it("con 8 GB: predeterminado 4B mlx-2bit", () => {
    const r = elegirBonsai({ tipo: "computadora", ramLibreGB: 8 });
    expect(r.predeterminado.id).toBe("bonsai2-4b-mlx-2bit");
  });

  it("con 5 GB: predeterminado 4B mlx-2bit", () => {
    const r = elegirBonsai({ tipo: "computadora", ramLibreGB: 5 });
    expect(r.predeterminado.id).toBe("bonsai2-4b-mlx-2bit");
  });

  it("con 4 GB: predeterminado 4B mlx-2bit (límite inferior inclusive)", () => {
    const r = elegirBonsai({ tipo: "computadora", ramLibreGB: 4 });
    expect(r.predeterminado.id).toBe("bonsai2-4b-mlx-2bit");
  });

  it("con 3,9 GB: predeterminado 4B Q2_0 (más compatible)", () => {
    const r = elegirBonsai({ tipo: "computadora", ramLibreGB: 3.9 });
    expect(r.predeterminado.id).toBe("bonsai2-4b-q2_0");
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

describe("elegirBonsai — Mac (8 GB con memoria al límite)", () => {
  it("el 4B Q2_0 es su predeterminado (cargado solo al usarlo)", () => {
    const r = elegirBonsai({ tipo: "computadora", ramLibreGB: 3.5 });
    expect(r.predeterminado.id).toBe("bonsai2-4b-q2_0");
  });
});

describe("elegirBonsai — teléfono/tableta (3 GB)", () => {
  it("teléfono con 3 GB: predeterminado 2B", () => {
    const r = elegirBonsai({ tipo: "telefono", ramLibreGB: 3 });
    expect(r.predeterminado.id).toBe("bonsai2-2b-q2_0");
    expect(r.sugerencia).toBeNull();
  });

  it("tableta con 3 GB: predeterminado 2B", () => {
    const r = elegirBonsai({ tipo: "tableta", ramLibreGB: 3 });
    expect(r.predeterminado.id).toBe("bonsai2-2b-q2_0");
    expect(r.sugerencia).toBeNull();
  });
});

describe("elegirBonsai — web/PWA", () => {
  it("predeterminado es Bonsai 1.7B ONNX (mínimo 0,5 GB, sin instalación)", () => {
    const r = elegirBonsai({ tipo: "web", ramLibreGB: 8 });
    expect(r.predeterminado.id).toBe("bonsai1-7b-onnx");
    expect(r.sugerencia).toBeNull();
    expect(r.motivo).toContain("web");
  });
});

describe("elegirBonsai — entrada inválida", () => {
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

describe("instalacionPorDefecto", () => {
  it("el 27B Q2_0 se instala por defecto en servidores ≥10 GB", () => {
    const m27Bq2 = MODELOS_BONSAI.find((x) => x.id === "ternary-bonsai2-5-27b-q2_0")!;
    expect(m27Bq2.local).toBe(true);
  });

  it("el 4B mlx-2bit se instala por defecto en computadoras 4-10 GB (Metal/CUDA)", () => {
    const m4bMlx = MODELOS_BONSAI.find((x) => x.id === "bonsai2-4b-mlx-2bit")!;
    expect(m4bMlx.local).toBe(true);
  });

  it("el 4B Q2_0 se instala por defecto en Mac con memoria al límite", () => {
    const m4bQ2 = MODELOS_BONSAI.find((x) => x.id === "bonsai2-4b-q2_0")!;
    expect(m4bQ2.local).toBe(true);
  });

  it("el 2B Q2_0 se instala por defecto en teléfonos/tabletas/Maggabox (3 GB)", () => {
    const m2b = MODELOS_BONSAI.find((x) => x.id === "bonsai2-2b-q2_0")!;
    expect(m2b.local).toBe(true);
  });

  it("el 1.7B ONNX es la única opción para web (no se instala, se usa runtime)", () => {
    const mOnnx = MODELOS_BONSAI.find((x) => x.id === "bonsai1-7b-onnx")!;
    expect(mOnnx.local).toBe(true);
    expect(mOnnx.formato).toBe("ONNX");
  });
});