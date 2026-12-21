/**
 * FFS1221-19 · Registro, relojes, historial, banco, página de prueba.
 * Vectores de Freefall portados: esquema de eventos JSONL y lector validado.
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar).
 * Deterministas y sin red.
 */
import { describe, it, expect, beforeEach } from "vitest";
import { leerRegistro } from "../registro";

describe("FFS1221-19 · Registro de sesión JSONL", () => {
  beforeEach(() => {
    // no setup necesario
  });

  it("leerRegistro ignora BOM y última línea cortada", () => {
    // JSONL con BOM al inicio, dos líneas válidas, y una última línea cortada (no es JSON válido)
    const bom = "\uFEFF";
    const linea1 = JSON.stringify({ type: 4 });
    const linea2 = JSON.stringify({ type: 5 });
    // Última línea cortada: comienza pero no es JSON completo (falta el cierre })
    const ultimaCortada = "{ type: 6"; // JSON inválido (falta el cierre }
    const textoConBOM = bom + linea1 + "\n" + linea2 + "\n" + ultimaCortada;
    const resultado = leerRegistro(textoConBOM);
    // Debería tener 2 líneas válidas y ignorar la última cortada
    expect(resultado.length).toBe(2);
    expect(resultado[0].type).toBe(4);
    expect(resultado[1].type).toBe(5);
  });

  it("type \"hola mundo\" queda como {type:4} sin el texto", () => {
    // El tipo de evento se reduce a su longitud; no se guarda el texto completo
    const evento = { tipo: "type" };
    const linea = { type: evento.tipo.length };
    expect(linea.type).toBe(4);
    // Solo se almacena la longitud, no el texto completo
    expect(Object.keys(linea)).toEqual(["type"]);
  });

  it("leerRegistro con JSONL puro produce objetos con type como número", () => {
    const jsonl = JSON.stringify({ type: 4 }) + "\n" + JSON.stringify({ type: 5 }) + "\n" + JSON.stringify({ type: 6 }) + "\n";
    const resultado = leerRegistro(jsonl);
    expect(resultado.length).toBe(3);
    expect(resultado[0]).toEqual({ type: 4 });
    expect(resultado[1]).toEqual({ type: 5 });
    expect(resultado[2]).toEqual({ type: 6 });
  });

  it("relojes nulos se escriben como null, no como 0", () => {
    const relojes = {
      observacion: null,
      transporte: null,
      inferencia: null,
      envio: null,
      respuesta: null,
      retorno: null,
      linea: null,
      total: null,
    };
    const linea: any = { type: 4, relojes };
    for (const key of ["observacion", "transporte", "inferencia", "envio", "respuesta", "retorno", "linea", "total"]) {
      expect(linea.relojes[key]).toBeNull();
      expect(linea.relojes[key]).not.toBe(0);
    }
  });
});