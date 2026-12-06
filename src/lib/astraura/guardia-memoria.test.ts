import { describe, expect, it } from "vitest";
import {
  decidirCarga,
  type EstadoMemoria,
  type PeticionCarga,
} from "./guardia-memoria";

describe("decidirCarga", () => {
  describe("caso de la Mac (8 GB RAM, intercambio lleno)", () => {
    it("rechaza si el intercambio está ocupado > 80%", () => {
      const estado: EstadoMemoria = {
        ramTotalGB: 8,
        ramLibreGB: 6,
        intercambioUsadoGB: 5,
        intercambioTotalGB: 6,
      };
      const peticion: PeticionCarga = { modeloGB: 2, margenGB: 1 };
      const resultado = decidirCarga(estado, peticion);
      expect(resultado.accion).toBe("rechazar");
      expect(resultado.sobranteGB).toBeCloseTo(-2, 2);
      expect(resultado.motivo).toBe("Intercambio ocupado al 83.33%, no se puede cargar.");
    });
  });

  describe("caso de la A1 (12 GB RAM, 5.8 libres, modelo 2.56 GB)", () => {
    it("carga si ramLibreGB - margen >= modeloGB", () => {
      const estado: EstadoMemoria = {
        ramTotalGB: 12,
        ramLibreGB: 5.8,
        intercambioUsadoGB: 1,
        intercambioTotalGB: 4,
      };
      const peticion: PeticionCarga = { modeloGB: 2.56, margenGB: 1 };
      const resultado = decidirCarga(estado, peticion);
      expect(resultado.accion).toBe("cargar");
      expect(resultado.sobranteGB).toBeCloseTo(2.24, 2);
      expect(resultado.motivo).toBe("RAM disponible suficiente para el modelo.");
    });
  });

  describe("descargar-otro", () => {
    it("descarga el modelo más grande si cabría después", () => {
      const estado: EstadoMemoria = {
        ramTotalGB: 8,
        ramLibreGB: 3,
        intercambioUsadoGB: 1,
        intercambioTotalGB: 2,
      };
      const peticion: PeticionCarga = { modeloGB: 4, margenGB: 1 };
      const resultados = decidirCarga(estado, peticion, ["modelo-pequeño-1b", "modelo-grande-3b"]);
      expect(resultados.accion).toBe("descargar-otro");
      expect(resultados.sobranteGB).toBeCloseTo(2, 2);
      expect(resultados.motivo).toBe("Se debe descargar modelo-grande-3b para cargar el nuevo modelo.");
    });
  });

  describe("margen por defecto", () => {
    it("usa margen de 1 GB si no se especifica", () => {
      const estado: EstadoMemoria = {
        ramTotalGB: 8,
        ramLibreGB: 2.5,
        intercambioUsadoGB: 0.5,
        intercambioTotalGB: 1,
      };
      const peticion: PeticionCarga = { modeloGB: 1 };
      const resultado = decidirCarga(estado, peticion);
      expect(resultado.accion).toBe("cargar");
      expect(resultado.sobranteGB).toBeCloseTo(1.5, 2);
    });
  });

  describe("entradas inválidas", () => {
    it("lanza error si algún número es negativo", () => {
      const estado: EstadoMemoria = {
        ramTotalGB: -8,
        ramLibreGB: 6,
        intercambioUsadoGB: 1,
        intercambioTotalGB: 2,
      };
      const peticion: PeticionCarga = { modeloGB: 2 };
      expect(() => decidirCarga(estado, peticion)).toThrow(
        "Valor inválido: los números no pueden ser negativos ni NaN."
      );
    });

    it("lanza error si algún número es NaN", () => {
      const estado: EstadoMemoria = {
        ramTotalGB: 8,
        ramLibreGB: NaN,
        intercambioUsadoGB: 1,
        intercambioTotalGB: 2,
      };
      const peticion: PeticionCarga = { modeloGB: 2 };
      expect(() => decidirCarga(estado, peticion)).toThrow(
        "Valor inválido: los números no pueden ser negativos ni NaN."
      );
    });

    it("lanza error si modeloGB es NaN", () => {
      const estado: EstadoMemoria = {
        ramTotalGB: 8,
        ramLibreGB: 6,
        intercambioUsadoGB: 1,
        intercambioTotalGB: 2,
      };
      const peticion: PeticionCarga = { modeloGB: NaN };
      expect(() => decidirCarga(estado, peticion)).toThrow(
        "Valor inválido: los números no pueden ser negativos ni NaN."
      );
    });
  });

  describe("rechazos adicionales", () => {
    it("rechaza si no cabe ni descargando nada", () => {
      const estado: EstadoMemoria = {
        ramTotalGB: 8,
        ramLibreGB: 1,
        intercambioUsadoGB: 0.5,
        intercambioTotalGB: 1,
      };
      const peticion: PeticionCarga = { modeloGB: 4 };
      const resultado = decidirCarga(estado, peticion, []);
      expect(resultado.accion).toBe("rechazar");
      expect(resultado.sobranteGB).toBeCloseTo(-3, 2);
    });

    it("rechaza si descargando no cabría", () => {
      const estado: EstadoMemoria = {
        ramTotalGB: 8,
        ramLibreGB: 1,
        intercambioUsadoGB: 0.5,
        intercambioTotalGB: 1,
      };
      const peticion: PeticionCarga = { modeloGB: 4 };
      const resultado = decidirCarga(estado, peticion, ["modelo-0.5b"]);
      expect(resultado.accion).toBe("rechazar");
      expect(resultado.sobranteGB).toBeCloseTo(-2.5, 2);
    });
  });
});