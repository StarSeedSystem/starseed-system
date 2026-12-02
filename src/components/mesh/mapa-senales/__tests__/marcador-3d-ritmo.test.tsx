import { describe, expect, it, vi } from "vitest";
import { faseDelPulso, tocaActualizarPulso } from "../marcador-3d";

describe("marcador-3d · lógica de pulso", () => {
  describe("faseDelPulso", () => {
    it("devuelve valores entre 0 y 1 cíclicamente cada PERIODO_PULSO_S segundos", () => {
      expect(faseDelPulso(0)).toBe(0);
      expect(faseDelPulso(1.2)).toBeCloseTo(1.2 / 2.4);
      expect(faseDelPulso(2.4)).toBe(0);
      expect(faseDelPulso(4.8)).toBe(0);
    });

    it("es cíclico, no crece indefinidamente", () => {
      expect(faseDelPulso(10)).toBe(faseDelPulso(10 % 2.4));
      expect(faseDelPulso(100)).toBe(faseDelPulso(100 % 2.4));
    });
  });

  describe("tocaActualizarPulso", () => {
    const INTERVALO = 1 / 24;

    it("devuelve true si nunca se actualizó (ultimo < 0)", () => {
      expect(tocaActualizarPulso(0, -1)).toBe(true);
      expect(tocaActualizarPulso(10, -5)).toBe(true);
    });

    it("devuelve true si el tiempo es anterior al último (reloj retrocedió)", () => {
      expect(tocaActualizarPulso(0.5, 1)).toBe(true);
    });

    it("devuelve true si han pasado al menos INTERVALO segundos desde la última actualización", () => {
      expect(tocaActualizarPulso(0, 0)).toBe(false);
      expect(tocaActualizarPulso(INTERVALO - 0.001, 0)).toBe(false);
      expect(tocaActualizarPulso(INTERVALO, 0)).toBe(true);
      expect(tocaActualizarPulso(2 * INTERVALO, 0)).toBe(true);
    });

    it("devuelve false entre actualizaciones", () => {
      const ultimo = 0;
      expect(tocaActualizarPulso(0.01, ultimo)).toBe(false);
      expect(tocaActualizarPulso(0.02, ultimo)).toBe(false);
      expect(tocaActualizarPulso(0.04, ultimo)).toBe(false);
    });

    it("permite actualizar si el tiempo está antes del último (caso de borde)", () => {
      expect(tocaActualizarPulso(-1, 0)).toBe(true);
    });
  });
});