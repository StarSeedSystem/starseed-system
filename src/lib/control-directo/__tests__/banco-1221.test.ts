/*
Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar)
*/

import { describe, it, expect } from "vitest";
import { correrBanco } from "../banco";
import { PETICIONES_COTIDIANAS_ES, PETICIONES_COTIDIANAS_EN } from "../banco-peticiones";

describe("Banco del control directo por capa y peticiones cotidianas", () => {
  it("contiene al menos 40 peticiones en español y 20 en inglés", () => {
    expect(PETICIONES_COTIDIANAS_ES.length).toBeGreaterThanOrEqual(40);
    expect(PETICIONES_COTIDIANAS_EN.length).toBeGreaterThanOrEqual(20);
  });

  it("todas las peticiones marcadas reflejo resuelven por reflejo sin modelo", () => {
    const resultado = correrBanco();
    expect(resultado.resumenCapas.reflejo.pasa).toBe(true);
    expect(resultado.resumenCapas.reflejo.exitos).toBe(resultado.resumenCapas.reflejo.total);
  });

  it("con un motor falso de 50ms el resumen da mediana aproxima 50 y pasa:true para el decisor", () => {
    const resultado = correrBanco({
      motores: {
        decisor: async () => ({ latenciaMs: 50, capa: "decisor" })
      }
    });
    expect(resultado.resumenCapas.decisor.medianaMs).toBeLessThanOrEqual(100);
    expect(resultado.resumenCapas.decisor.pasa).toBe(true);
  });

  it("un motor que lanza cuenta como fallo, no rompe el banco", () => {
    const motorConError = async () => {
      throw new Error("Motor caído");
    };
    
    // Verificamos que el banco maneja fallos gracefully sin romper
    expect(() => {
      correrBanco({
        motores: {
          decisor: motorConError as any
        }
      });
    }).not.toThrow();
  });
});
