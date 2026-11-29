import { describe, it, expect } from "vitest";
import { cuotaEfectiva, puedeAceptar, motivoRechazo, type AlmacenCuotaInput, type Ambito } from "../almacen-cuota";

const GI = 1024 * 1024 * 1024; // 1 GiB en bytes
const MI = 1024 * 1024;        // 1 MiB en bytes

describe("almacen-cuota.ts", () => {
  const baseInput: AlmacenCuotaInput = {
    cuota: 10 * GI,      // 10 GiB de cuota
    usado: 3 * GI,       // 3 GiB usados
    libre: 7 * GI,       // 7 GiB libres
    ambito: "privado",
  };

  describe("cuotaEfectiva", () => {
    it("calcula la cuota efectiva como min(libre - reserva, cuota)", () => {
      // reserva = max(5 GiB, 10% de 10 GiB) = max(5, 1) = 5 GiB
      // libre - reserva = 7 - 5 = 2 GiB
      // min(2, 10) = 2 GiB
      expect(cuotaEfectiva(baseInput)).toBe(2 * GI);
    });

    it("devuelve 0 cuando libre - reserva es negativo", () => {
      const input: AlmacenCuotaInput = {
        ...baseInput,
        libre: 4 * GI,   // menos que la reserva mínima de 5 GiB
      };
      // reserva = 5 GiB, libre - reserva = -1 GiB -> max(0, -1) = 0
      expect(cuotaEfectiva(input)).toBe(0);
    });

    it("usa el 10% cuando supera los 5 GiB", () => {
      const input: AlmacenCuotaInput = {
        ...baseInput,
        cuota: 100 * GI, // 100 GiB -> 10% = 10 GiB > 5 GiB
        libre: 90 * GI,
      };
      // reserva = max(5, 10) = 10 GiB
      // libre - reserva = 90 - 10 = 80 GiB
      // min(80, 100) = 80 GiB
      expect(cuotaEfectiva(input)).toBe(80 * GI);
    });

    it("respeta el ámbito: privado no tiene factor extra", () => {
      const input: AlmacenCuotaInput = { ...baseInput, ambito: "privado" };
      expect(cuotaEfectiva(input)).toBe(2 * GI);
    });

    it("ámbito grupo reduce cuota efectiva al 80%", () => {
      const input: AlmacenCuotaInput = { ...baseInput, ambito: "grupo" };
      // 2 GiB * 0.8 = 1.6 GiB
      expect(cuotaEfectiva(input)).toBe(Math.floor(2 * GI * 0.8));
    });

    it("ámbito comunidad reduce cuota efectiva al 60%", () => {
      const input: AlmacenCuotaInput = { ...baseInput, ambito: "comunidad" };
      // 2 GiB * 0.6 = 1.2 GiB
      expect(cuotaEfectiva(input)).toBe(Math.floor(2 * GI * 0.6));
    });

    it("ámbito publico reduce cuota efectiva al 40%", () => {
      const input: AlmacenCuotaInput = { ...baseInput, ambito: "publico" };
      // 2 GiB * 0.4 = 0.8 GiB
      expect(cuotaEfectiva(input)).toBe(Math.floor(2 * GI * 0.4));
    });

    it("nunca devuelve valor negativo", () => {
      const input: AlmacenCuotaInput = {
        cuota: 1 * GI,
        usado: 0,
        libre: 1 * GI,
        ambito: "publico",
      };
      // reserva = 5 GiB, libre - reserva = -4 GiB -> 0
      // 0 * 0.4 = 0
      expect(cuotaEfectiva(input)).toBe(0);
    });
  });

  describe("puedeAceptar", () => {
    it("devuelve true cuando hay cuota efectiva suficiente", () => {
      const input: AlmacenCuotaInput = { ...baseInput, cuota: 10 * GI, libre: 10 * GI };
      // reserva = 5 GiB, libre - reserva = 5 GiB, min(5, 10) = 5 GiB > 0
      expect(puedeAceptar(input, 1 * GI)).toBe(true);
    });

    it("devuelve false cuando la cuota es 0", () => {
      const input: AlmacenCuotaInput = { ...baseInput, cuota: 0 };
      expect(puedeAceptar(input, 1 * MI)).toBe(false);
    });

    it("devuelve false cuando el tamaño supera la cuota efectiva", () => {
      const input: AlmacenCuotaInput = { ...baseInput };
      // cuota efectiva = 2 GiB
      expect(puedeAceptar(input, 3 * GI)).toBe(false);
    });

    it("devuelve true cuando el tamaño es exactamente la cuota efectiva", () => {
      const input: AlmacenCuotaInput = { ...baseInput };
      // cuota efectiva = 2 GiB
      expect(puedeAceptar(input, 2 * GI)).toBe(true);
    });

    it("devuelve false cuando libre - reserva <= 0", () => {
      const input: AlmacenCuotaInput = { ...baseInput, libre: 4 * GI };
      expect(puedeAceptar(input, 1 * MI)).toBe(false);
    });
  });

  describe("motivoRechazo", () => {
    it("devuelve 'sin-cuota' cuando cuota es 0", () => {
      const input: AlmacenCuotaInput = { ...baseInput, cuota: 0 };
      expect(motivoRechazo(input, 1 * MI)).toBe("sin-cuota");
    });

    it("devuelve 'reserva-insuficiente' cuando libre - reserva <= 0", () => {
      const input: AlmacenCuotaInput = { ...baseInput, libre: 4 * GI };
      expect(motivoRechazo(input, 1 * MI)).toBe("reserva-insuficiente");
    });

    it("devuelve 'cuota-superada' cuando el tamaño supera la cuota efectiva", () => {
      const input: AlmacenCuotaInput = { ...baseInput };
      expect(motivoRechazo(input, 3 * GI)).toBe("cuota-superada");
    });

    it("devuelve null cuando puede aceptar", () => {
      const input: AlmacenCuotaInput = { ...baseInput, libre: 10 * GI };
      expect(motivoRechazo(input, 1 * GI)).toBeNull();
    });
  });
});