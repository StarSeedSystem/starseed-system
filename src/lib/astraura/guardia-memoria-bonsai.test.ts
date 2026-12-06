import { describe, it, expect } from "vitest";
import { elegirBonsai, CATALOGO_BONSAI, type ModeloBonsai, type TipoAparato } from "./guardia-memoria-bonsai";

describe("CATALOGO_BONSAI", () => {
  it("tiene 5 modelos ordenados de mayor a menor tamaño", () => {
    expect(CATALOGO_BONSAI).toHaveLength(5);
    expect(CATALOGO_BONSAI[0].id).toBe("ternary-bonsai2-5-27b-q2_0");
    expect(CATALOGO_BONSAI[0].tamanoGb).toBe(7.67);
    expect(CATALOGO_BONSAI[4].id).toBe("ternary-bonsai1-7b-onnx");
    expect(CATALOGO_BONSAI[4].tamanoGb).toBe(0.5);
  });

  it("el 27B requiere 10 GB libres", () => {
    expect(CATALOGO_BONSAI[0].ramMinimaLibreGb).toBe(10);
  });
});

describe("elegirBonsai", () => {
  const m27b: ModeloBonsai = CATALOGO_BONSAI[0];
  const m9b: ModeloBonsai = CATALOGO_BONSAI[1];
  const m4b: ModeloBonsai = CATALOGO_BONSAI[2];
  const m2b: ModeloBonsai = CATALOGO_BONSAI[3];
  const mOnnx: ModeloBonsai = CATALOGO_BONSAI[4];

  it("servidor con 5.8 GB libres (margen 1) → 4.8 GB usables → 9B local y 27B remoto", () => {
    const r = elegirBonsai({ aparato: "servidor", ramLibreGb: 5.8 });
    expect(r.local).toBe(m9b);
    expect(r.remoto).toBe(m27b);
    expect(r.motivo).toContain("4,8");
  });

  it("servidor con 18 GB → 27B local y remoto null", () => {
    const r = elegirBonsai({ aparato: "servidor", ramLibreGb: 18 });
    expect(r.local).toBe(m27b);
    expect(r.remoto).toBeNull();
  });

  it("Mac con 2.5 GB → 1.5 GB usables < 2 GB → 2B local", () => {
    const r = elegirBonsai({ aparato: "servidor", ramLibreGb: 2.5 });
    expect(r.local).toBe(m2b);
  });

  it("computadora con 20 GB → 9B como máximo (no pasa de 9B)", () => {
    const r = elegirBonsai({ aparato: "computadora", ramLibreGb: 20 });
    expect(r.local).toBe(m9b);
    expect(r.remoto).toBeNull();
  });

  it("telefono con 8 GB → 2B local", () => {
    const r = elegirBonsai({ aparato: "telefono", ramLibreGb: 8 });
    expect(r.local).toBe(m2b);
  });

  it("web con 0 GB → 1.7B ONNX", () => {
    const r = elegirBonsai({ aparato: "web", ramLibreGb: 0 });
    expect(r.local).toBe(mOnnx);
  });

  it("RAM negativa → tratada como 0 → local null", () => {
    const r = elegirBonsai({ aparato: "servidor", ramLibreGb: -5 });
    expect(r.local).toBeNull();
  });

  it("RAM NaN → tratada como 0 → local null", () => {
    const r = elegirBonsai({ aparato: "servidor", ramLibreGb: NaN });
    expect(r.local).toBeNull();
  });

  it("RAM Infinity → tratada como 0 → local null", () => {
    const r = elegirBonsai({ aparato: "servidor", ramLibreGb: Infinity });
    expect(r.local).toBeNull();
  });

  it("margen personalizado de 0", () => {
    const r = elegirBonsai({ aparato: "servidor", ramLibreGb: 11, margenGb: 0 });
    expect(r.local).toBe(m27b);
  });

  it("margen personalizado de 0 con 9 GB → 9B local y 27B remoto", () => {
    const r = elegirBonsai({ aparato: "servidor", ramLibreGb: 9, margenGb: 0 });
    expect(r.local).toBe(m9b);
    expect(r.remoto).toBe(m27b);
  });

  it("motivo lleva coma decimal", () => {
    const r = elegirBonsai({ aparato: "servidor", ramLibreGb: 5.8 });
    expect(r.motivo).toMatch(/\d+,\d/);
  });
});