import { describe, expect, it } from "vitest";
import type { Nota } from "../notas-revision";
import { guardarNota, leerNota } from "../notas-revision";

describe("notas-revision", () => {
  const crearAlmacen = (): Map<string, Nota> => new Map();

  describe("guardarNota", () => {
    it("guarda correctamente y sube la revisión", () => {
      const almacen = crearAlmacen();
      const resultado = guardarNota(almacen, {
        tema: "test-tema",
        texto: "Contenido de prueba",
        revisionEsperada: 0,
      });
      expect(resultado).toEqual({ ok: true });
      expect(almacen.get("test-tema")?.texto).toBe("Contenido de prueba");
      expect(almacen.get("test-tema")?.revision).toBe(1);
    });

    it("falla si la revisión esperada es vieja", () => {
      const almacen = crearAlmacen();
      almacen.set("test-tema", { tema: "test-tema", texto: "Texto actual", revision: 3 });

      const resultado = guardarNota(almacen, {
        tema: "test-tema",
        texto: "Nuevo texto",
        revisionEsperada: 2,
      });

      expect(resultado).toEqual({
        ok: false,
        motivo: "revision-vieja",
        actual: "Texto actual",
        revision: 3,
      });
    });

    it("actualiza correctamente cuando la revisión coincide", () => {
      const almacen = crearAlmacen();
      almacen.set("test-tema", { tema: "test-tema", texto: "Texto antiguo", revision: 5 });

      const resultado = guardarNota(almacen, {
        tema: "test-tema",
        texto: "Texto nuevo",
        revisionEsperada: 5,
      });

      expect(resultado).toEqual({ ok: true });
      expect(almacen.get("test-tema")?.texto).toBe("Texto nuevo");
      expect(almacen.get("test-tema")?.revision).toBe(6);
    });
  });

  describe("límites de tamaño", () => {
    it("rechaza texto mayor a 8192 bytes para temas distintos a 'perfil'", () => {
      const almacen = crearAlmacen();
      const textoGrande = "x".repeat(8193);

      const resultado = guardarNota(almacen, {
        tema: "otro-tema",
        texto: textoGrande,
        revisionEsperada: 0,
      });

      expect(resultado).toEqual({ ok: false, motivo: "demasiado-grande" });
    });

    it("rechaza texto mayor a 4096 bytes para tema 'perfil'", () => {
      const almacen = crearAlmacen();
      const textoGrande = "x".repeat(4097);

      const resultado = guardarNota(almacen, {
        tema: "perfil",
        texto: textoGrande,
        revisionEsperada: 0,
      });

      expect(resultado).toEqual({ ok: false, motivo: "demasiado-grande" });
    });

    it("acepta texto de 8192 bytes para temas distintos a 'perfil'", () => {
      const almacen = crearAlmacen();
      const textoExacto = "x".repeat(8192);

      const resultado = guardarNota(almacen, {
        tema: "tema-normal",
        texto: textoExacto,
        revisionEsperada: 0,
      });

      expect(resultado).toEqual({ ok: true });
    });

    it("cuenta bytes UTF-8 correctamente", () => {
      const almacen = crearAlmacen();
      const emojis = "😀".repeat(3000);

      const resultado = guardarNota(almacen, {
        tema: "emoji-test",
        texto: emojis,
        revisionEsperada: 0,
      });

      expect(resultado).toEqual({
        ok: false,
        motivo: "demasiado-grande",
      });
    });
  });

  describe("límite de temas", () => {
    it("rechaza cuando hay 50 temas y se intenta agregar el 51º", () => {
      const almacen = crearAlmacen();

      for (let i = 0; i < 50; i++) {
        almacen.set(`tema-${i}`, { tema: `tema-${i}`, texto: `contenido ${i}`, revision: 1 });
      }

      const resultado = guardarNota(almacen, {
        tema: "tema-51",
        texto: "nuevo contenido",
        revisionEsperada: 0,
      });

      expect(resultado).toEqual({ ok: false, motivo: "demasiados-temas" });
    });

    it("permite guardar en el 50º tema cuando aún no hay 50", () => {
      const almacen = crearAlmacen();

      for (let i = 0; i < 49; i++) {
        almacen.set(`tema-${i}`, { tema: `tema-${i}`, texto: `contenido ${i}`, revision: 1 });
      }

      const resultado = guardarNota(almacen, {
        tema: "tema-49",
        texto: "nuevo contenido",
        revisionEsperada: 0,
      });

      expect(resultado).toEqual({ ok: true });
    });

    it("permite sobrescribir un tema existente sin aumentar el contador", () => {
      const almacen = crearAlmacen();

      for (let i = 0; i < 50; i++) {
        almacen.set(`tema-${i}`, { tema: `tema-${i}`, texto: `contenido ${i}`, revision: 1 });
      }

      const resultado = guardarNota(almacen, {
        tema: "tema-25",
        texto: "nuevo contenido",
        revisionEsperada: 1,
      });

      expect(resultado).toEqual({ ok: true });
      expect(almacen.size).toBe(50);
    });
  });
});

describe("leerNota", () => {
  const crearAlmacen = (): Map<string, Nota> => new Map();

  it("devuelve la nota cuando existe", () => {
    const almacen = crearAlmacen();
    almacen.set("mi-tema", { tema: "mi-tema", texto: "Mi contenido", revision: 3 });

    const resultado = leerNota(almacen, "mi-tema");

    expect(resultado).toEqual({ tema: "mi-tema", texto: "Mi contenido", revision: 3 });
  });

  it("devuelve null para un tema inexistente", () => {
    const almacen = crearAlmacen();

    const resultado = leerNota(almacen, "tema-inexistente");

    expect(resultado).toBeNull();
  });
});