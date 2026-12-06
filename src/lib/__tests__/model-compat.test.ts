/**
 * Pruebas unitarias para validarCompatibilidad.
 * Funciones puras: entrada → salida, sin red, sin disco, sin procesos.
 */
import { describe, it, expect } from "vitest";
import { validarCompatibilidad, type ModeloMetadato } from "../model-compat";

const CATALOGO_BASE: ModeloMetadato[] = [
  { id: "llama-3.2-1b", nombre: "Llama 3.2 1B", ramMinGB: 1, ramMaxGB: 2 },
  { id: "llama-3.2-3b", nombre: "Llama 3.2 3B", ramMinGB: 3, ramMaxGB: 6 },
  { id: "mixtral-8x7b", nombre: "Mixtral 8x7B", ramMinGB: 8, ramMaxGB: 16 },
  { id: "nemotron", nombre: "Nemotron", ramMinGB: 4, ramMaxGB: 8 },
];

describe("validarCompatibilidad", () => {
  it("debe devolver cabe=true cuando la RAM disponible cubre el mínimo del modelo", () => {
    const resultado = validarCompatibilidad(CATALOGO_BASE, "llama-3.2-1b", 2);
    expect(resultado).toEqual({
      cabe: true,
      mensaje: expect.any(String),
      ramNecesaria: 1,
    });
    expect(resultado.cabe).toBe(true);
  });

  it("debe devolver cabe=false cuando la RAM disponible es insuficiente", () => {
    const resultado = validarCompatibilidad(CATALOGO_BASE, "mixtral-8x7b", 4);
    expect(resultado).toEqual({
      cabe: false,
      mensaje: expect.any(String),
      ramNecesaria: 8,
    });
    expect(resultado.cabe).toBe(false);
  });

  it("debe devolver cabe=false para modelo inexistente", () => {
    const resultado = validarCompatibilidad(CATALOGO_BASE, "modelo-inexistente", 16);
    expect(resultado).toEqual({
      cabe: false,
      mensaje: expect.any(String),
      ramNecesaria: 0,
    });
    expect(resultado.cabe).toBe(false);
  });

  it("debe manejar RAM disponible negativa", () => {
    const resultado = validarCompatibilidad(CATALOGO_BASE, "llama-3.2-1b", -1);
    expect(resultado).toEqual({
      cabe: false,
      mensaje: expect.any(String),
      ramNecesaria: 0,
    });
    expect(resultado.cabe).toBe(false);
  });

  it("debe devolver cabe=false cuando el catálogo está vacío", () => {
    const vacio: ModeloMetadato[] = [];
    const resultado = validarCompatibilidad(vacio, "llama-3.2-1b", 2);
    expect(resultado).toEqual({
      cabe: false,
      mensaje: expect.any(String),
      ramNecesaria: 0,
    });
    expect(resultado.cabe).toBe(false);
  });

  it("debe devolver mensaje coherente con ramNecesaria", () => {
    const resultado = validarCompatibilidad(CATALOGO_BASE, "nemotron", 4);
    expect(resultado.ramNecesaria).toBe(4);
    expect(typeof resultado.mensaje).toBe("string");
    expect(resultado.cabe).toBe(true);
  });
});
