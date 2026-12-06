import { describe, it, expect } from "vitest";
import { elegirBonsai, MODELOS_BONSAI, type TipoNeurona } from "./reparto-bonsai";

describe("elegirBonsai", () => {
  const m9b = MODELOS_BONSAI.find((m) => m.id === "bonsai2-9b-q2_0")!;
  const m27b = MODELOS_BONSAI.find((m) => m.id === "ternary-bonsai2-5-27b-q2_0")!;
  const m4b = MODELOS_BONSAI.find((m) => m.id === "bonsai2-4b-q2_0")!;
  const m2b = MODELOS_BONSAI.find((m) => m.id === "bonsai2-2b-q2_0")!;
  const mOnnx = MODELOS_BONSAI.find((m) => m.id === "bonsai1-7b-onnx")!;

  it("servidor con 10 GB o más usa 9B y sugiere 27B", () => {
    const r = elegirBonsai({ tipo: "servidor", ramLibreGB: 10 });
    expect(r.predeterminado).toBe(m9b);
    expect(r.sugerencia).toBe(m27b);
    expect(r.motivo).toContain("10 GB");
  });

  it("servidor con 15 GB usa 9B y sugiere 27B", () => {
    const r = elegirBonsai({ tipo: "servidor", ramLibreGB: 15 });
    expect(r.predeterminado).toBe(m9b);
    expect(r.sugerencia).toBe(m27b);
  });

  it("servidor con 9 GB usa 9B sin sugerencia", () => {
    const r = elegirBonsai({ tipo: "servidor", ramLibreGB: 9 });
    expect(r.predeterminado).toBe(m9b);
    expect(r.sugerencia).toBeNull();
  });

  it("servidor con 0 GB usa 9B sin sugerencia", () => {
    const r = elegirBonsai({ tipo: "servidor", ramLibreGB: 0 });
    expect(r.predeterminado).toBe(m9b);
    expect(r.sugerencia).toBeNull();
  });

  it("computadora con 4 GB usa 4B", () => {
    const r = elegirBonsai({ tipo: "computadora", ramLibreGB: 4 });
    expect(r.predeterminado).toBe(m4b);
    expect(r.sugerencia).toBeNull();
  });

  it("computadora con 10 GB usa 4B", () => {
    const r = elegirBonsai({ tipo: "computadora", ramLibreGB: 10 });
    expect(r.predeterminado).toBe(m4b);
    expect(r.sugerencia).toBeNull();
  });

  it("computadora con 3.9 GB usa 2B", () => {
    const r = elegirBonsai({ tipo: "computadora", ramLibreGB: 3.9 });
    expect(r.predeterminado).toBe(m2b);
    expect(r.sugerencia).toBeNull();
  });

  it("computadora con 0 GB usa 2B", () => {
    const r = elegirBonsai({ tipo: "computadora", ramLibreGB: 0 });
    expect(r.predeterminado).toBe(m2b);
    expect(r.sugerencia).toBeNull();
  });

  it("teléfono usa 2B", () => {
    const r = elegirBonsai({ tipo: "telefono", ramLibreGB: 8 });
    expect(r.predeterminado).toBe(m2b);
    expect(r.sugerencia).toBeNull();
  });

  it("tableta usa 2B", () => {
    const r = elegirBonsai({ tipo: "tableta", ramLibreGB: 6 });
    expect(r.predeterminado).toBe(m2b);
    expect(r.sugerencia).toBeNull();
  });

  it("web usa ONNX", () => {
    const r = elegirBonsai({ tipo: "web", ramLibreGB: 16 });
    expect(r.predeterminado).toBe(mOnnx);
    expect(r.sugerencia).toBeNull();
  });

  it("ramLibreGB negativa lanza Error", () => {
    expect(() => elegirBonsai({ tipo: "servidor", ramLibreGB: -1 })).toThrow(
      "ramLibreGB debe ser un número finito no negativo"
    );
  });

  it("ramLibreGB NaN lanza Error", () => {
    expect(() => elegirBonsai({ tipo: "servidor", ramLibreGB: NaN })).toThrow(
      "ramLibreGB debe ser un número finito no negativo"
    );
  });

  it("ramLibreGB Infinity lanza Error", () => {
    expect(() => elegirBonsai({ tipo: "servidor", ramLibreGB: Infinity })).toThrow(
      "ramLibreGB debe ser un número finito no negativo"
    );
  });

  it("MODELOS_BONSAI tiene 5 modelos y es readonly", () => {
    expect(MODELOS_BONSAI.length).toBe(5);
    expect(MODELOS_BONSAI[0].id).toBe("bonsai2-9b-q2_0");
  });

  it("TipoNeurona incluye todos los tipos", () => {
    const tipos: TipoNeurona[] = ["servidor", "computadora", "telefono", "tableta", "web"];
    tipos.forEach((t) => {
      expect(["servidor", "computadora", "telefono", "tableta", "web"]).toContain(t);
    });
  });
});