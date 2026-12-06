import { describe, it, expect } from "vitest";
import { validarDatos, ResultadoValidacion } from "../../../scripts/validacion/esquema-entrada";

describe("validarDatos", () => {
  describe("casos válidos", () => {
    it("valida string correctamente", () => {
      const resultado = validarDatos("hola", { tipo: "string", obligatorio: true });
      expect(resultado.valido).toBe(true);
      expect(resultado.errores).toHaveLength(0);
    });

    it("valida number correctamente", () => {
      const resultado = validarDatos(42, { tipo: "number", obligatorio: true });
      expect(resultado.valido).toBe(true);
      expect(resultado.errores).toHaveLength(0);
    });

    it("valida boolean correctamente", () => {
      const resultado = validarDatos(true, { tipo: "boolean", obligatorio: true });
      expect(resultado.valido).toBe(true);
      expect(resultado.errores).toHaveLength(0);
    });

    it("valida null cuando no es obligatorio", () => {
      const resultado = validarDatos(null, { tipo: "string", obligatorio: false });
      expect(resultado.valido).toBe(true);
      expect(resultado.errores).toHaveLength(0);
    });

    it("valida email correctamente", () => {
      const resultado = validarDatos("test@example.com", { tipo: "string", email: true, obligatorio: true });
      expect(resultado.valido).toBe(true);
      expect(resultado.errores).toHaveLength(0);
    });

    it("valida número dentro de rango", () => {
      const resultado = validarDatos(50, { tipo: "number", min: 0, max: 100, obligatorio: true });
      expect(resultado.valido).toBe(true);
      expect(resultado.errores).toHaveLength(0);
    });
  });

  describe("tipos incorrectos", () => {
    it("rechaza string cuando se espera number", () => {
      const resultado = validarDatos("42", { tipo: "number", obligatorio: true });
      expect(resultado.valido).toBe(false);
      expect(resultado.errores).toContain("Tipo incorrecto: se esperaba number, se recibió string");
    });

    it("rechaza number cuando se espera string", () => {
      const resultado = validarDatos(42, { tipo: "string", obligatorio: true });
      expect(resultado.valido).toBe(false);
      expect(resultado.errores).toContain("Tipo incorrecto: se esperaba string, se recibió number");
    });

    it("rechaza boolean cuando se espera string", () => {
      const resultado = validarDatos(true, { tipo: "string", obligatorio: true });
      expect(resultado.valido).toBe(false);
      expect(resultado.errores).toContain("Tipo incorrecto: se esperaba string, se recibió boolean");
    });

    it("rechaza null cuando es obligatorio", () => {
      const resultado = validarDatos(null, { tipo: "string", obligatorio: true });
      expect(resultado.valido).toBe(false);
      expect(resultado.errores).toContain("El campo es obligatorio");
    });
  });

  describe("valores fuera de rango", () => {
    it("rechaza número menor al mínimo", () => {
      const resultado = validarDatos(-5, { tipo: "number", min: 0, max: 100, obligatorio: true });
      expect(resultado.valido).toBe(false);
      expect(resultado.errores).toContain("Valor menor al mínimo: -5 < 0");
    });

    it("rechaza número mayor al máximo", () => {
      const resultado = validarDatos(150, { tipo: "number", min: 0, max: 100, obligatorio: true });
      expect(resultado.valido).toBe(false);
      expect(resultado.errores).toContain("Valor mayor al máximo: 150 > 100");
    });

    it("rechaza email con formato inválido", () => {
      const resultado = validarDatos("no-es-email", { tipo: "string", email: true, obligatorio: true });
      expect(resultado.valido).toBe(false);
      expect(resultado.errores).toContain("Formato de email inválido");
    });

    it("rechaza email sin @", () => {
      const resultado = validarDatos("testexample.com", { tipo: "string", email: true, obligatorio: true });
      expect(resultado.valido).toBe(false);
      expect(resultado.errores).toContain("Formato de email inválido");
    });

    it("rechaza email sin dominio", () => {
      const resultado = validarDatos("test@", { tipo: "string", email: true, obligatorio: true });
      expect(resultado.valido).toBe(false);
      expect(resultado.errores).toContain("Formato de email inválido");
    });
  });
});