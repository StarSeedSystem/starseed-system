import { describe, it, expect } from "vitest";
import { elegirBonsai, tipoNeuronaValido } from "./reparto-bonsai";

describe("elegirBonsai", () => {
  describe("regla 1: ramLibreGB >= 10", () => {
    it("elige 27B con 10 GB exactos", () => {
      const r = elegirBonsai({ tipo: "servidor", ramLibreGB: 10 });
      expect(r.modelo).toBe("Ternary Bonsai 2.5 27B");
      expect(r.cuantizacion).toBe("Q2_0");
      expect(r.tamanoGB).toBe(7.67);
      expect(r.local).toBe(true);
      expect(r.sugerencia27B).toBe(true);
    });

    it("elige 27B con 15 GB en computadora", () => {
      const r = elegirBonsai({ tipo: "computadora", ramLibreGB: 15 });
      expect(r.modelo).toBe("Ternary Bonsai 2.5 27B");
      expect(r.sugerencia27B).toBe(true);
    });

    it("elige 27B con 20 GB en telefono", () => {
      const r = elegirBonsai({ tipo: "telefono", ramLibreGB: 20 });
      expect(r.modelo).toBe("Ternary Bonsai 2.5 27B");
      expect(r.sugerencia27B).toBe(true);
    });
  });

  describe("regla 2: servidor con 3 <= ramLibreGB < 10", () => {
    it("elige 9B con 3 GB exactos en servidor", () => {
      const r = elegirBonsai({ tipo: "servidor", ramLibreGB: 3 });
      expect(r.modelo).toBe("Ternary Bonsai 2 9B");
      expect(r.cuantizacion).toBe("Q2_0");
      expect(r.tamanoGB).toBe(2.56);
      expect(r.local).toBe(true);
      expect(r.sugerencia27B).toBe(false);
    });

    it("elige 9B con 9.9 GB en servidor", () => {
      const r = elegirBonsai({ tipo: "servidor", ramLibreGB: 9.9 });
      expect(r.modelo).toBe("Ternary Bonsai 2 9B");
    });

    it("NO elige 9B con 2.9 GB en servidor (cae a regla 4)", () => {
      const r = elegirBonsai({ tipo: "servidor", ramLibreGB: 2.9 });
      expect(r.modelo).toBe("Ternary Bonsai 2 2B");
    });
  });

  describe("regla 3: computadora con ramLibreGB >= 1.5", () => {
    it("elige 4B con 1.5 GB exactos en computadora", () => {
      const r = elegirBonsai({ tipo: "computadora", ramLibreGB: 1.5 });
      expect(r.modelo).toBe("Ternary Bonsai 2 4B");
      expect(r.cuantizacion).toBe("Q2_0");
      expect(r.tamanoGB).toBe(1.21);
      expect(r.local).toBe(true);
      expect(r.sugerencia27B).toBe(false);
    });

    it("elige 4B con 2.9 GB en computadora", () => {
      const r = elegirBonsai({ tipo: "computadora", ramLibreGB: 2.9 });
      expect(r.modelo).toBe("Ternary Bonsai 2 4B");
    });

    it("NO elige 4B con 1.49 GB en computadora (cae a regla 4)", () => {
      const r = elegirBonsai({ tipo: "computadora", ramLibreGB: 1.49 });
      expect(r.modelo).toBe("Ternary Bonsai 2 2B");
    });
  });

  describe("regla 4: telefono, tableta, o fallback", () => {
    it("elige 2B en telefono con 4 GB", () => {
      const r = elegirBonsai({ tipo: "telefono", ramLibreGB: 4 });
      expect(r.modelo).toBe("Ternary Bonsai 2 2B");
      expect(r.cuantizacion).toBe("Q2_0");
      expect(r.tamanoGB).toBe(0.55);
    });

    it("elige 2B en tableta con 2 GB", () => {
      const r = elegirBonsai({ tipo: "tableta", ramLibreGB: 2 });
      expect(r.modelo).toBe("Ternary Bonsai 2 2B");
    });

    it("elige 2B en servidor con 1 GB (fallback)", () => {
      const r = elegirBonsai({ tipo: "servidor", ramLibreGB: 1 });
      expect(r.modelo).toBe("Ternary Bonsai 2 2B");
    });

    it("elige 2B en computadora con 1 GB (fallback)", () => {
      const r = elegirBonsai({ tipo: "computadora", ramLibreGB: 1 });
      expect(r.modelo).toBe("Ternary Bonsai 2 2B");
    });
  });

  describe("regla 5: web", () => {
    it("elige 1.7B ONNX en web", () => {
      const r = elegirBonsai({ tipo: "web", ramLibreGB: 8 });
      expect(r.modelo).toBe("Ternary Bonsai 1.7B");
      expect(r.cuantizacion).toBe("ONNX");
      expect(r.tamanoGB).toBe(0.5);
    });
  });

  describe("ramLibreGB menor que tamaño del modelo -> local false", () => {
    it("telefono con 0.4 GB elige 2B pero local false", () => {
      const r = elegirBonsai({ tipo: "telefono", ramLibreGB: 0.4 });
      expect(r.modelo).toBe("Ternary Bonsai 2 2B");
      expect(r.local).toBe(false);
      expect(r.motivo).toContain("se usa a distancia");
    });

    it("tableta con 0.4 GB elige 2B pero local false", () => {
      const r = elegirBonsai({ tipo: "tableta", ramLibreGB: 0.4 });
      expect(r.modelo).toBe("Ternary Bonsai 2 2B");
      expect(r.local).toBe(false);
    });

    it("web con 0.4 GB elige 1.7B pero local false", () => {
      const r = elegirBonsai({ tipo: "web", ramLibreGB: 0.4 });
      expect(r.modelo).toBe("Ternary Bonsai 1.7B");
      expect(r.local).toBe(false);
      expect(r.motivo).toContain("se usa a distancia");
    });

    it("servidor con 0.4 GB (fallback a 2B) local false", () => {
      const r = elegirBonsai({ tipo: "servidor", ramLibreGB: 0.4 });
      expect(r.modelo).toBe("Ternary Bonsai 2 2B");
      expect(r.local).toBe(false);
    });
  });

  describe("entrada inválida: ramLibreGB negativo o NaN", () => {
    it("lanza Error con ramLibreGB negativo", () => {
      expect(() => elegirBonsai({ tipo: "servidor", ramLibreGB: -1 })).toThrowError(
        "ramLibreGB debe ser un número positivo",
      );
    });

    it("lanza Error con ramLibreGB NaN", () => {
      expect(() => elegirBonsai({ tipo: "servidor", ramLibreGB: NaN })).toThrowError(
        "ramLibreGB debe ser un número positivo",
      );
    });
  });
});

describe("tipoNeuronaValido", () => {
  it("acepta tipos válidos", () => {
    expect(tipoNeuronaValido("servidor")).toBe(true);
    expect(tipoNeuronaValido("computadora")).toBe(true);
    expect(tipoNeuronaValido("telefono")).toBe(true);
    expect(tipoNeuronaValido("tableta")).toBe(true);
    expect(tipoNeuronaValido("web")).toBe(true);
  });

  it("rechaza tipos inválidos", () => {
    expect(tipoNeuronaValido("otro")).toBe(false);
    expect(tipoNeuronaValido("")).toBe(false);
  });
});