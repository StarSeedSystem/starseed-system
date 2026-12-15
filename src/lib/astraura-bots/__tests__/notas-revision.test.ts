import { describe, expect, it } from "vitest";
import {
  guardarNota,
  leerNota,
  type Nota,
  type GuardarErrorRevisionVieja,
  type GuardarErrorDemasiadoGrande,
  type GuardarErrorDemasiadosTemas,
} from "../notas-revision";

const AHORA = 1_800_000_000_000;

function almacen() {
  return new Map<string, Nota>();
}

describe("guardarNota", () => {
  it("guarda una nota nueva y devuelve revision 1", () => {
    const a = almacen();
    const r = guardarNota(a, { tema: "perfil", texto: "Hola", revisionEsperada: 0 });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.revision).toBe(1);
    expect(leerNota(a, "perfil")).toEqual({ tema: "perfil", texto: "Hola", revision: 1 });
  });

  it("actualiza una nota existente subiendo la revision", () => {
    const a = almacen();
    guardarNota(a, { tema: "tema1", texto: "v1", revisionEsperada: 0 });
    const r = guardarNota(a, { tema: "tema1", texto: "v2", revisionEsperada: 1 });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.revision).toBe(2);
    expect(leerNota(a, "tema1")?.texto).toBe("v2");
  });

  it("falla si la revision esperada no coincide y devuelve el texto actual", () => {
    const a = almacen();
    guardarNota(a, { tema: "tema1", texto: "v1", revisionEsperada: 0 });
    const r = guardarNota(a, { tema: "tema1", texto: "v2", revisionEsperada: 0 });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      const e = r as GuardarErrorRevisionVieja;
      expect(e.motivo).toBe("revision-vieja");
      expect(e.actual).toBe("v1");
      expect(e.revision).toBe(1);
    }
    expect(leerNota(a, "tema1")?.texto).toBe("v1");
  });

  it("rechaza texto mayor a 4096 bytes para tema 'perfil'", () => {
    const a = almacen();
    const textoLargo = "a".repeat(4097);
    const r = guardarNota(a, { tema: "perfil", texto: textoLargo, revisionEsperada: 0 });
    expect(r.ok).toBe(false);
    if (!r.ok) expect((r as GuardarErrorDemasiadoGrande).motivo).toBe("demasiado-grande");
  });

  it("rechaza texto mayor a 8192 bytes para otros temas", () => {
    const a = almacen();
    const textoLargo = "a".repeat(8193);
    const r = guardarNota(a, { tema: "otro", texto: textoLargo, revisionEsperada: 0 });
    expect(r.ok).toBe(false);
    if (!r.ok) expect((r as GuardarErrorDemasiadoGrande).motivo).toBe("demasiado-grande");
  });

  it("cuenta bytes UTF-8: 3000 emojis superan el limite de perfil", () => {
    const a = almacen();
    // Cada emoji son 4 bytes en UTF-8
    const emojis = "😀".repeat(3000); // 12000 bytes
    const r = guardarNota(a, { tema: "perfil", texto: emojis, revisionEsperada: 0 });
    expect(r.ok).toBe(false);
    if (!r.ok) expect((r as GuardarErrorDemasiadoGrande).motivo).toBe("demasiado-grande");
  });

  it("rechaza mas de 50 temas por bot", () => {
    const a = almacen();
    for (let i = 0; i < 50; i++) {
      const r = guardarNota(a, { tema: `tema${i}`, texto: "x", revisionEsperada: 0 });
      expect(r.ok).toBe(true);
    }
    const r = guardarNota(a, { tema: "tema50", texto: "x", revisionEsperada: 0 });
    expect(r.ok).toBe(false);
    if (!r.ok) expect((r as GuardarErrorDemasiadosTemas).motivo).toBe("demasiados-temas");
  });
});

describe("leerNota", () => {
  it("devuelve null para tema inexistente", () => {
    const a = almacen();
    expect(leerNota(a, "no-existe")).toBeNull();
  });

  it("devuelve la nota guardada", () => {
    const a = almacen();
    guardarNota(a, { tema: "tema1", texto: "contenido", revisionEsperada: 0 });
    const nota = leerNota(a, "tema1");
    expect(nota).toEqual({ tema: "tema1", texto: "contenido", revision: 1 });
  });
});