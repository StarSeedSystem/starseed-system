import { describe, expect, it } from "vitest";
import { guardarNota, leerNota, type Nota } from "../notas-revision";

describe("guardarNota", () => {
  it("guarda el documento completo y sube la revisión", () => {
    const almacen = new Map<string, Nota>();
    const resultado = guardarNota(almacen, {
      tema: "perfil",
      texto: "Prefiere respuestas breves y ejemplos claros.",
      revisionEsperada: 0,
    });

    expect(resultado.ok).toBe(true);
    expect(leerNota(almacen, "perfil")).toEqual({
      tema: "perfil",
      texto: "Prefiere respuestas breves y ejemplos claros.",
      revision: 1,
    });
  });

  it("actualizar un tema existente sube su revisión", () => {
    const almacen = new Map<string, Nota>([
      ["perfil", { tema: "perfil", texto: "Texto anterior", revision: 2 }],
    ]);

    expect(guardarNota(almacen, {
      tema: "perfil",
      texto: "Texto nuevo",
      revisionEsperada: 2,
    }).ok).toBe(true);
    expect(leerNota(almacen, "perfil")?.revision).toBe(3);
  });
});

describe("límites de bytes UTF-8", () => {
  it("permite 4096 bytes en perfil y 8192 en otros temas", () => {
    const almacen = new Map<string, Nota>();

    expect(guardarNota(almacen, {
      tema: "perfil",
      texto: "🙂".repeat(1024),
      revisionEsperada: 0,
    }).ok).toBe(true);
    expect(guardarNota(almacen, {
      tema: "trabajo",
      texto: "🙂".repeat(2048),
      revisionEsperada: 0,
    }).ok).toBe(true);
  });

  it("rechaza un byte de más y un texto de 3000 emojis", () => {
    const almacen = new Map<string, Nota>();

    expect(guardarNota(almacen, {
      tema: "perfil",
      texto: "🙂".repeat(1024) + "a",
      revisionEsperada: 0,
    })).toEqual({ ok: false, motivo: "demasiado-grande" });
    expect(guardarNota(almacen, {
      tema: "perfil",
      texto: "🙂".repeat(3000),
      revisionEsperada: 0,
    })).toEqual({ ok: false, motivo: "demasiado-grande" });
    expect(guardarNota(almacen, {
      tema: "trabajo",
      texto: "🙂".repeat(2048) + "a",
      revisionEsperada: 0,
    })).toEqual({ ok: false, motivo: "demasiado-grande" });
  });
});

describe("control de revisión", () => {
  it("rechaza una revisión vieja y devuelve el texto actual sin sobrescribirlo", () => {
    const almacen = new Map<string, Nota>([
      ["perfil", { tema: "perfil", texto: "Texto vigente", revision: 3 }],
    ]);

    const resultado = guardarNota(almacen, {
      tema: "perfil",
      texto: "Texto atrasado",
      revisionEsperada: 2,
    });

    expect(resultado).toEqual({
      ok: false,
      motivo: "revision-vieja",
      actual: "Texto vigente",
      revision: 3,
    });
    expect(leerNota(almacen, "perfil")?.texto).toBe("Texto vigente");
  });

  it("devuelve null al leer un tema inexistente", () => {
    expect(leerNota(new Map<string, Nota>(), "tema")).toBeNull();
  });
});

describe("tope de temas", () => {
  it("rechaza el tema 51 sin alterar los 50 existentes", () => {
    const almacen = new Map<string, Nota>();
    for (let indice = 0; indice < 50; indice += 1) {
      const tema = `tema-${indice}`;
      almacen.set(tema, { tema, texto: `Texto ${indice}`, revision: 1 });
    }

    const resultado = guardarNota(almacen, {
      tema: "tema-50",
      texto: "Texto nuevo",
      revisionEsperada: 0,
    });

    expect(resultado).toEqual({ ok: false, motivo: "demasiados-temas" });
    expect(almacen.size).toBe(50);
    expect(leerNota(almacen, "tema-50")).toBeNull();
  });
});
