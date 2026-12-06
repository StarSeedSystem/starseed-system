import { describe, it, expect } from "vitest";
import { detectarModeloBonsai } from "./detector-capas";

describe("detectarModeloBonsai", () => {
  it("devuelve 27B cuando RAM es exactamente 10GB", () => {
    const res = detectarModeloBonsai(10);
    expect(res.modeloOptimo).toBe("27B");
    expect(res.ramDisponibleGB).toBe(10);
  });

  it("devuelve 27B cuando RAM es mayor a 10GB (ej. 16GB)", () => {
    const res = detectarModeloBonsai(16);
    expect(res.modeloOptimo).toBe("27B");
    expect(res.ramDisponibleGB).toBe(16);
  });

  it("devuelve 9B cuando RAM es exactamente 6GB", () => {
    const res = detectarModeloBonsai(6);
    expect(res.modeloOptimo).toBe("9B");
    expect(res.ramDisponibleGB).toBe(6);
  });

  it("devuelve 9B cuando RAM está entre 6 y 10GB (ej. 8GB)", () => {
    const res = detectarModeloBonsai(8);
    expect(res.modeloOptimo).toBe("9B");
    expect(res.ramDisponibleGB).toBe(8);
  });

  it("devuelve 9B justo por debajo de 10GB (ej. 9.9GB)", () => {
    const res = detectarModeloBonsai(9.9);
    expect(res.modeloOptimo).toBe("9B");
    expect(res.ramDisponibleGB).toBe(9.9);
  });

  it("devuelve 4B cuando RAM es exactamente 4GB", () => {
    const res = detectarModeloBonsai(4);
    expect(res.modeloOptimo).toBe("4B");
    expect(res.ramDisponibleGB).toBe(4);
  });

  it("devuelve 4B cuando RAM está entre 4 y 6GB (ej. 5GB)", () => {
    const res = detectarModeloBonsai(5);
    expect(res.modeloOptimo).toBe("4B");
    expect(res.ramDisponibleGB).toBe(5);
  });

  it("devuelve 4B justo por debajo de 6GB (ej. 5.9GB)", () => {
    const res = detectarModeloBonsai(5.9);
    expect(res.modeloOptimo).toBe("4B");
    expect(res.ramDisponibleGB).toBe(5.9);
  });

  it("devuelve 2B cuando RAM es menor a 4GB (ej. 3.9GB)", () => {
    const res = detectarModeloBonsai(3.9);
    expect(res.modeloOptimo).toBe("2B");
    expect(res.ramDisponibleGB).toBe(3.9);
  });

  it("devuelve 2B cuando RAM es 0GB", () => {
    const res = detectarModeloBonsai(0);
    expect(res.modeloOptimo).toBe("2B");
    expect(res.ramDisponibleGB).toBe(0);
  });

  it("devuelve fallback 2B para entrada inválida string", () => {
    const res = detectarModeloBonsai("8" as unknown as number);
    expect(res.modeloOptimo).toBe("2B");
    expect(res.ramDisponibleGB).toBe(0);
  });

  it("devuelve fallback 2B para entrada inválida null", () => {
    const res = detectarModeloBonsai(null as unknown as number);
    expect(res.modeloOptimo).toBe("2B");
    expect(res.ramDisponibleGB).toBe(0);
  });

  it("devuelve fallback 2B para entrada inválida undefined", () => {
    const res = detectarModeloBonsai(undefined as unknown as number);
    expect(res.modeloOptimo).toBe("2B");
    expect(res.ramDisponibleGB).toBe(0);
  });

  it("devuelve fallback 2B para entrada NaN", () => {
    const res = detectarModeloBonsai(NaN);
    expect(res.modeloOptimo).toBe("2B");
    expect(res.ramDisponibleGB).toBe(0);
  });

  it("devuelve fallback 2B para RAM negativa", () => {
    const res = detectarModeloBonsai(-2);
    expect(res.modeloOptimo).toBe("2B");
    expect(res.ramDisponibleGB).toBe(0);
  });
});
