import { describe, it, expect } from "vitest";
import { validarMetadatos } from "./validar-metadatos";

describe("validarMetadatos", () => {
  it("acepta metadatos válidos con todos los campos requeridos", () => {
    const metaValido = {
      nombre: "modelo-luna",
      version: "1.2.3",
      tipo: "reconocimiento",
    };

    expect(validarMetadatos(metaValido)).toBe(true);
  });

  it("rechaza metadatos con campo nombre faltante", () => {
    const metaSinNombre = {
      version: "2.0.0",
      tipo: "reconocimiento",
    };

    expect(validarMetadatos(metaSinNombre)).toBe(false);
  });

  it("rechaza metadatos con campo version faltante", () => {
    const metaSinVersion = {
      nombre: "modelo-luna",
      tipo: "reconocimiento",
    };

    expect(validarMetadatos(metaSinVersion)).toBe(false);
  });

  it("rechaza metadatos con campo tipo faltante", () => {
    const metaSinTipo = {
      nombre: "modelo-luna",
      version: "2.0.0",
    };

    expect(validarMetadatos(metaSinTipo)).toBe(false);
  });

  it("rechaza tipo incorrecto en nombre", () => {
    const metaTipoNombre = {
      nombre: 123,
      version: "1.0.0",
      tipo: "reconocimiento",
    };

    expect(validarMetadatos(metaTipoNombre)).toBe(false);
  });

  it("rechaza tipo incorrecto en version", () => {
    const metaTipoVersion = {
      nombre: "modelo-luna",
      version: 123,
      tipo: "reconocimiento",
    };

    expect(validarMetadatos(metaTipoVersion)).toBe(false);
  });

  it("rechaza tipo incorrecto en tipo", () => {
    const metaTipoTipo = {
      nombre: "modelo-luna",
      version: "1.0.0",
      tipo: 456,
    };

    expect(validarMetadatos(metaTipoTipo)).toBe(false);
  });

  it("rechaza version con formato invalido", () => {
    const metaVersionInvalida = {
      nombre: "modelo-luna",
      version: "1.2",
      tipo: "reconocimiento",
    };

    expect(validarMetadatos(metaVersionInvalida)).toBe(false);
  });

  it("rechaza version con letras", () => {
    const metaVersionLetras = {
      nombre: "modelo-luna",
      version: "abc.def.ghi",
      tipo: "reconocimiento",
    };

    expect(validarMetadatos(metaVersionLetras)).toBe(false);
  });

  it("acepta tamano opcional válido", () => {
    const metaConTamano = {
      nombre: "modelo-luna",
      version: "1.0.0",
      tipo: "reconocimiento",
      tamano: 500,
    };

    expect(validarMetadatos(metaConTamano)).toBe(true);
  });

  it("rechaza tamano negativo", () => {
    const metaTamanoNegativo = {
      nombre: "modelo-luna",
      version: "1.0.0",
      tipo: "reconocimiento",
      tamano: -10,
    };

    expect(validarMetadatos(metaTamanoNegativo)).toBe(false);
  });

  it("rechaza tamano no numérico", () => {
    const metaTamanoTexto = {
      nombre: "modelo-luna",
      version: "1.0.0",
      tipo: "reconocimiento",
      tamano: "500",
    };

    expect(validarMetadatos(metaTamanoTexto)).toBe(false);
  });
});