import { describe, it, expect } from "vitest";
import { guardarNota, leerNota, type Nota } from "../notas-revision";

describe("notas-revision", () => {
  it("debe guardar una nota nueva", () => {
    const almacen = new Map<string, Nota>();
    const resultado = guardarNota(almacen, { tema: "perfil", texto: "hola", revisionEsperada: 0 });
    expect(resultado).toEqual({ ok: true, revision: 1 });
    expect(leerNota(almacen, "perfil")).toEqual({ tema: "perfil", texto: "hola", revision: 1 });
  });

  it("debe fallar al guardar con revisión vieja", () => {
    const almacen = new Map<string, Nota>();
    guardarNota(almacen, { tema: "perfil", texto: "v1", revisionEsperada: 0 });
    const resultado = guardarNota(almacen, { tema: "perfil", texto: "v2", revisionEsperada: 0 });
    expect(resultado).toEqual({
      ok: false,
      motivo: "revision-vieja",
      actual: "v1",
      revision: 1
    });
  });

  it("debe fallar si el texto supera el límite de bytes", () => {
    const almacen = new Map<string, Nota>();
    const textoGrande = "a".repeat(4097);
    const resultado = guardarNota(almacen, { tema: "perfil", texto: textoGrande, revisionEsperada: 0 });
    expect(resultado).toEqual({ ok: false, motivo: "demasiado-grande" });
  });

  it("debe fallar si hay mas de 50 temas", () => {
    const almacen = new Map<string, Nota>();
    for (let i = 0; i < 50; i++) {
      almacen.set(`tema${i}`, { tema: `tema${i}`, texto: "x", revision: 1 });
    }
    const resultado = guardarNota(almacen, { tema: "nuevo", texto: "x", revisionEsperada: 0 });
    expect(resultado).toEqual({ ok: false, motivo: "demasiado-temas" });
  });

  it("debe retornar null al leer un tema inexistente", () => {
    const almacen = new Map<string, Nota>();
    expect(leerNota(almacen, "inexistente")).toBeNull();
  });
});
