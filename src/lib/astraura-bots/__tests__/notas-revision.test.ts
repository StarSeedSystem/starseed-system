// Pruebas de notas de revisión con almacenes inyectados y reloj fijo (BOT1012).

import { describe, expect, it } from "vitest";
import {
  guardarNota,
  leerNota,
  obtenerNotas,
  obtenerTemas,
  type Nota,
} from "../notas-revision";

const AHORA = 1_800_000_000_000; // marca fija: determinismo en todos los tests

const inicioAlmacen: Map<string, Nota> = new Map([
  ["saludo", { tema: "saludo", texto: "Hola Mundo", revision: 1 }],
  ["config", { tema: "config", texto: "Configuración inicial", revision: 3 }],
]);

describe("guardarNota", () => {
  it("guarda una nueva nota con revision 1", () => {
    const almacen = new Map(inicioAlmacen);
    const resultado = guardarNota(almacen, {
      tema: "nuevo",
      texto: "Nueva nota",
      revisionEsperada: 0,
    });
    expect(resultado.ok).toBe(true);
    expect(resultado.revision).toBe(1);
    expect(almacen.get("nuevo")).toMatchObject({ tema: "nuevo", revision: 1 });
  });

  it("actualiza la revisión al guardar con la revisión correcta", () => {
    const almacen = new Map(inicioAlmacen);
    const resultado = guardarNota(almacen, {
      tema: "saludo",
      texto: "Hola Universo",
      revisionEsperada: 1,
    });
    expect(resultado.ok).toBe(true);
    expect(resultado.revision).toBe(2);
    expect(almacen.get("saludo")?.texto).toBe("Hola Universo");
  });

  it("fallúa si la revisión esperada no coincide con la actual", () => {
    const almacen = new Map(inicioAlmacen);
    const resultado = guardarNota(almacen, {
      tema: "saludo",
      texto: "Hola Mundo",
      revisionEsperada: 99,
    });
    expect(resultado.ok).toBe(false);
    expect(resultado.motivo).toBe("revision-vieja");
    expect(resultado.actual).toBe("Hola Mundo");
    expect(resultado.revision).toBe(1);
  });

  it("limita el tema 'perfil' a 4096 bytes", () => {
    const almacen = new Map(inicioAlmacen);
    const perfilLargo = "x".repeat(5000);
    const resultado = guardarNota(almacen, {
      tema: "perfil",
      texto: perfilLargo,
      revisionEsperada: 0,
    });
    expect(resultado.ok).toBe(false);
    expect(resultado.motivo).toBe("demasiado-grande");
  });

  it("limita cualquier otro tema a 8192 bytes", () => {
    const almacen = new Map(inicioAlmacen);
    const otroLargo = "y".repeat(9000);
    const resultado = guardarNota(almacen, {
      tema: "otro",
      texto: otroLargo,
      revisionEsperada: 0,
    });
    expect(resultado.ok).toBe(false);
    expect(resultado.motivo).toBe("demasiado-grande");
  });

  it("un texto de 3000 emojis falla (UTF-8 > 8192 bytes)", () => {
    const almacen = new Map(inicioAlmacen);
    const emojis3000 = "😀".repeat(3000);
    const resultado = guardarNota(almacen, {
      tema: "test-emojis",
      texto: emojis3000,
      revisionEsperada: 0,
    });
    expect(resultado.ok).toBe(false);
    expect(resultado.motivo).toBe("demasiado-grande");
  });

  it("rechaza cuando ya hay 50 temas (máximo)", () => {
    const mapaLleno = new Map<string, Nota>();
    for (let i = 0; i < 50; i++) {
      mapaLleno.set(`tema-${i}`, { tema: `tema-${i}`, texto: "x", revision: 1 });
    }
    const resultado = guardarNota(mapaLleno, {
      tema: "nuevo",
      texto: "nuevo",
      revisionEsperada: 0,
    });
    expect(resultado.ok).toBe(false);
    expect(resultado.motivo).toBe("máximo-de-temas");
  });

  it("guarda bien y devuelve el texto y revisión actualizados", () => {
    const almacen = new Map(inicioAlmacen);
    const resultado = guardarNota(almacen, {
      tema: "config",
      texto: "Configuración actualizada",
      revisionEsperada: 3,
    });
    expect(resultado.ok).toBe(true);
    expect(resultado.revision).toBe(4);
    expect(resultado.actual).toBe("Configuración actualizada");
    expect(almacen.get("config")?.revision).toBe(4);
  });
});

describe("leerNota", () => {
  it("devuelve la nota cuando existe", () => {
    const almacen = new Map(inicioAlmacen);
    const resultado = leerNota(almacen, "saludo");
    expect(resultado).toMatchObject({ tema: "saludo", texto: "Hola Mundo", revision: 1 });
  });

  it("devuelve null para un tema inexistente", () => {
    const almacen = new Map(inicioAlmacen);
    const resultado = leerNota(almacen, "inexistente");
    expect(resultado).toBeNull();
  });
});

describe("obtenerTemas y obtenerNotas", () => {
  it("devuelve todos los temas", () => {
    const almacen = new Map(inicioAlmacen);
    const temas = obtenerTemas(almacen);
    expect(temas).toEqual(["saludo", "config"]);
  });

  it("devuelve todas las notas", () => {
    const almacen = new Map(inicioAlmacen);
    const notas = obtenerNotas(almacen);
    expect(notas).toHaveLength(2);
    expect(notas[0]).toMatchObject({ tema: "saludo", texto: "Hola Mundo", revision: 1 });
  });
});