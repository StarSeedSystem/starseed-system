/**
 * FPA1221A · tolerancia del puntero (Freefall "tu entrada gana")
 * Vector de Freefall: Pointer tolerance Sensible/Estándar/Asistida y gracia de 300 ms.
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar).
 */

import { beforeEach, describe, it, expect } from "vitest";
import { debePausar, setUltimaAccionAgente } from "@/lib/control-directo/tolerancia-puntero";

describe("tolerancia-puntero · FPA1221A", () => {
  beforeEach(() => {
    setUltimaAccionAgente(0);
  });

  describe("sensible", () => {
    it("10 px → pausa", () => {
      const movimientos = [{ t: Date.now(), x: 10, y: 0 }];
      expect(debePausar(movimientos, "sensible")).toBe(true);
    });

    it("menor a 10 px → no pausa", () => {
      const movimientos = [{ t: Date.now(), x: 5, y: 0 }];
      expect(debePausar(movimientos, "sensible")).toBe(false);
    });
  });

  describe("estándar", () => {
    it("3 eventos de 1 px en 200 ms → no pausa", () => {
      const ahora = Date.now();
      const movimientos = [
        { t: ahora, x: 1, y: 0 },
        { t: ahora + 50, x: 1, y: 0 },
        { t: ahora + 150, x: 1, y: 0 },
      ];
      expect(debePausar(movimientos, "estandar")).toBe(false);
    });

    it("desplazamiento de 40 px → pausa", () => {
      const ahora = Date.now();
      const movimientos = [
        { t: ahora, x: 0, y: 0 },
        { t: ahora + 100, x: 40, y: 0 },
      ];
      expect(debePausar(movimientos, "estandar")).toBe(true);
    });
  });

  describe("asistida", () => {
    it("60 px repartidos en temblor (ida y vuelta) → no pausa", () => {
      const ahora = Date.now();
      // Temblor ida y vuelta: ir y volver al mismo punto
      const movimientos = [
        { t: ahora, x: 0, y: 0 },
        { t: ahora + 50, x: 30, y: 0 },
        { t: ahora + 100, x: 0, y: 0 },
        { t: ahora + 150, x: -30, y: 0 },
        { t: ahora + 200, x: 0, y: 0 },
      ];
      expect(debePausar(movimientos, "asistida")).toBe(false);
    });

    it("150 px en una dirección → pausa", () => {
      const ahora = Date.now();
      const movimientos = [
        { t: ahora, x: 0, y: 0 },
        { t: ahora + 100, x: 150, y: 0 },
      ];
      expect(debePausar(movimientos, "asistida")).toBe(true);
    });
  });

  describe("gracia de 300 ms", () => {
    it("dentro de 300 ms tras acción del agente → no pausa", () => {
      setUltimaAccionAgente(Date.now());
      const movimientos = [{ t: Date.now(), x: 50, y: 0 }];
      expect(debePausar(movimientos, "estandar")).toBe(false);
    });

    it("fuera de 300 ms tras acción del agente → pausa posible", () => {
      setUltimaAccionAgente(Date.now() - 500);
      const movimientos = [{ t: Date.now(), x: 50, y: 0 }];
      expect(debePausar(movimientos, "estandar")).toBe(true);
    });
  });
});