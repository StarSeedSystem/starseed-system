import { describe, it, expect } from "vitest";
import { elegirBonsai, CATALOGO_BONSAI } from "./guardia-memoria-bonsai";

describe("elegirBonsai", () => {
  it("A1 con 5,8 GB libres → 9B local y 27B remoto", () => {
    // 5.8 - 1 (margen) = 4.8. 4.8 permite 4B (2GB) y 9B (4GB). 9B es el mejor local.
    const resultado = elegirBonsai({ aparato: "computadora", ramLibreGb: 5.8 });
    expect(resultado.local?.id).toBe("bonsai-9b-q2");
    expect(resultado.remoto?.id).toBe("bonsai-27b-q2");
  });

  it("servidor con 18 GB → 27B local y remoto null", () => {
    const resultado = elegirBonsai({ aparato: "servidor", ramLibreGb: 18 });
    expect(resultado.local?.id).toBe("bonsai-27b-q2");
    expect(resultado.remoto).toBeNull();
  });

  it("Mac con 2,5 GB → 2B (2,5 − 1 = 1,5 < 2)", () => {
    // 2.5 - 1 = 1.5. 1.5 < 2 (RAM minima del 4B), pero >= 1 (RAM minima del 2B).
    const resultado = elegirBonsai({ aparato: "computadora", ramLibreGb: 2.5 });
    expect(resultado.local?.id).toBe("bonsai-2b-q2");
  });

  it("computadora con 20 GB → 9B como máximo", () => {
    const resultado = elegirBonsai({ aparato: "computadora", ramLibreGb: 20 });
    expect(resultado.local?.id).toBe("bonsai-9b-q2");
  });

  it("teléfono con 8 GB → 2B", () => {
    const resultado = elegirBonsai({ aparato: "telefono", ramLibreGb: 8 });
    expect(resultado.local?.id).toBe("bonsai-2b-q2");
  });

  it("web con 0 GB → 1.7B ONNX", () => {
    const resultado = elegirBonsai({ aparato: "web", ramLibreGb: 0 });
    expect(resultado.local?.id).toBe("bonsai-1.7b-onnx");
  });

  it("RAM negativa o NaN → local null", () => {
    expect(elegirBonsai({ aparato: "computadora", ramLibreGb: -1 }).local).toBeNull();
    expect(elegirBonsai({ aparato: "computadora", ramLibreGb: NaN }).local).toBeNull();
  });

  it("margen personalizado de 0", () => {
    // RAM 1.5. Con margen 1 -> permite 1B. Con margen 0 -> permite 1.5 -> 2GB
    const resMargen1 = elegirBonsai({ aparato: "computadora", ramLibreGb: 1.5, margenGb: 1 });
    expect(resMargen1.local?.id).toBeUndefined(); // 1.5 - 1 = 0.5 < 1 (RAM minima del 2B)
    
    const resMargen0 = elegirBonsai({ aparato: "computadora", ramLibreGb: 1.5, margenGb: 0 });
    expect(resMargen0.local?.id).toBe("bonsai-2b-q2"); // 1.5 >= 1
  });

  it("catálogo ordenado de mayor a menor", () => {
    for (let i = 0; i < CATALOGO_BONSAI.length - 1; i++) {
      expect(CATALOGO_BONSAI[i].tamanoGb).toBeGreaterThan(CATALOGO_BONSAI[i + 1].tamanoGb);
    }
  });

  it("motivo lleva coma decimal", () => {
    const res = elegirBonsai({ aparato: "web", ramLibreGb: 0 });
    expect(res.motivo).toMatch(/\d,\d/);
  });
});
