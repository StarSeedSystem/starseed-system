import { describe, it, expect } from "vitest";
import { respuestaSiNo } from "@/lib/control-directo/confirmacion-voz";

describe("respuestaSiNo", () => {
  it("debe devolver 'si' para 'Sí, adelante.'", () => {
    expect(respuestaSiNo("Sí, adelante.")).toBe("si");
  });

  it("devolver 'no' para 'no lo hagas'", () => {
    expect(respuestaSiNo("no lo hagas")).toBe("no");
  });

  it("devuelva null para 'sí pero no'", () => {
    expect(respuestaSiNo("sí pero no")).toBe(null);
  });

  it("devolver 'si' para 'sí'", () => {
    expect(respuestaSiNo("sí")).toBe("si");
  });

  it("devolver 'si' para 'si'", () => {
    expect(respuestaSiNo("si")).toBe("si");
  });

  it("devolver 'no' para 'no'", () => {
    expect(respuestaSiNo("no")).toBe("no");
  });

  it("devolver null para frases ambiguas", () => {
    expect(respuestaSiNo("quizá")).toBe(null);
    expect(respuestaSiNo("maybe")).toBe(null);
  });

  it("devolver 'si' para 'yes'", () => {
    expect(respuestaSiNo("yes")).toBe("si");
  });

  it("devolver 'si' para 'go ahead'", () => {
    expect(respuestaSiNo("go ahead")).toBe("si");
  });

  it("devolver 'no' para 'cancel'", () => {
    expect(respuestaSiNo("cancel")).toBe("no");
  });

  it("devolver 'no' para 'stop'", () => {
    expect(respuestaSiNo("stop")).toBe("no");
  });

  it("devolver 'si' para 'vale'", () => {
    expect(respuestaSiNo("vale")).toBe("si");
  });

  it("devolver 'si' para 'adelante'", () => {
    expect(respuestaSiNo("adelante")).toBe("si");
  });

  it("devolver 'no' para 'no gracias'", () => {
    expect(respuestaSiNo("no gracias")).toBe("no");
  });

  it("tolere signos de puntuación", () => {
    expect(respuestaSiNo("sí!")).toBe("si");
    expect(respuestaSiNo("no?")).toBe("no");
  });
});