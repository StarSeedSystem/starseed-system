import { describe, it, expect } from "vitest";
import { detectarCapaOptima, CapaModelo } from "./detector-capas";

describe("detector-capas", () => {
  describe("umbrales exactos", () => {
    it("devuelve 27B con 10 GB exactos", () => {
      expect(detectarCapaOptima(10)).toBe("27B");
    });

    it("devuelve 9B con 6 GB exactos", () => {
      expect(detectarCapaOptima(6)).toBe("9B");
    });

    it("devuelve 4B con 4 GB exactos", () => {
      expect(detectarCapaOptima(4)).toBe("4B");
    });
  });

  describe("valores límite (justo por encima/debajo)", () => {
    it("devuelve 27B con 10.1 GB (justo por encima de 10)", () => {
      expect(detectarCapaOptima(10.1)).toBe("27B");
    });

    it("devuelve 9B con 9.9 GB (justo por debajo de 10)", () => {
      expect(detectarCapaOptima(9.9)).toBe("9B");
    });

    it("devuelve 9B con 6.1 GB (justo por encima de 6)", () => {
      expect(detectarCapaOptima(6.1)).toBe("9B");
    });

    it("devuelve 4B con 5.9 GB (justo por debajo de 6)", () => {
      expect(detectarCapaOptima(5.9)).toBe("4B");
    });

    it("devuelve 4B con 4.1 GB (justo por encima de 4)", () => {
      expect(detectarCapaOptima(4.1)).toBe("4B");
    });

    it("devuelve 2B con 3.9 GB (justo por debajo de 4)", () => {
      expect(detectarCapaOptima(3.9)).toBe("2B");
    });
  });

  describe("tipos de entrada inválidos", () => {
    it("lanza error con número negativo", () => {
      expect(() => detectarCapaOptima(-1)).toThrow("RAM disponible debe ser un número positivo");
    });

    it("lanza error con cero", () => {
      expect(() => detectarCapaOptima(0)).toThrow("RAM disponible debe ser un número positivo");
    });

    it("lanza error con NaN", () => {
      expect(() => detectarCapaOptima(NaN)).toThrow("RAM disponible debe ser un número válido");
    });

    it("lanza error con Infinity", () => {
      expect(() => detectarCapaOptima(Infinity)).toThrow("RAM disponible debe ser un número finito");
    });

    it("lanza error con string numérica", () => {
      expect(() => detectarCapaOptima("8" as unknown as number)).toThrow("RAM disponible debe ser un número");
    });

    it("lanza error con null", () => {
      expect(() => detectarCapaOptima(null as unknown as number)).toThrow("RAM disponible debe ser un número");
    });

    it("lanza error con undefined", () => {
      expect(() => detectarCapaOptima(undefined as unknown as number)).toThrow("RAM disponible debe ser un número");
    });
  });

  describe("fallback correcto", () => {
    it("devuelve 2B con 3 GB (bien por debajo de 4)", () => {
      expect(detectarCapaOptima(3)).toBe("2B");
    });

    it("devuelve 2B con 1 GB", () => {
      expect(detectarCapaOptima(1)).toBe("2B");
    });

    it("devuelve 2B con 0.5 GB", () => {
      expect(detectarCapaOptima(0.5)).toBe("2B");
    });
  });
});