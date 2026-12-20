// DCK1220A · Historial del portapapeles del OS (contrato architecture/control-directo-freefall-1217.md §9).
import { describe, it, expect } from "vitest";
import {
  crearHistorialPortapapeles,
  pareceSecreto,
  TOPE_PORTAPAPELES,
} from "../historial-portapapeles";

describe("historial del portapapeles (DCK1220A)", () => {
  it("apunta lo copiado, lo más nuevo primero, sin duplicar", () => {
    const h = crearHistorialPortapapeles();
    h.anotar("hola");
    h.anotar("mundo");
    h.anotar("hola");
    expect(h.elementos().map((e) => e.texto)).toEqual(["hola", "mundo"]);
  });

  it("ignora vacíos y lo que parece una clave", () => {
    const h = crearHistorialPortapapeles();
    expect(h.anotar("   ")).toBe(false);
    const clave = ["s", "k-", "a".repeat(40)].join("");
    expect(pareceSecreto(clave)).toBe(true);
    expect(h.anotar(clave)).toBe(false);
    expect(pareceSecreto("una frase normal con espacios")).toBe(false);
    expect(h.elementos()).toHaveLength(0);
  });

  it("respeta el tope pero nunca quita lo fijado", () => {
    const h = crearHistorialPortapapeles();
    h.anotar("fijo");
    h.fijar(h.elementos()[0].id, true);
    for (let i = 0; i < TOPE_PORTAPAPELES + 5; i++) h.anotar(`t${i}`);
    const textos = h.elementos().map((e) => e.texto);
    expect(textos.length).toBe(TOPE_PORTAPAPELES);
    expect(textos).toContain("fijo");
    expect(textos[0]).toBe("fijo");
  });

  it("se puede pausar, quitar y borrar (lo fijado se queda al borrar)", () => {
    const h = crearHistorialPortapapeles();
    h.pausar(true);
    expect(h.anotar("x")).toBe(false);
    h.pausar(false);
    h.anotar("a");
    h.anotar("b");
    h.fijar(h.elementos().find((e) => e.texto === "a")!.id, true);
    h.quitar(h.elementos().find((e) => e.texto === "b")!.id);
    h.anotar("c");
    h.borrar();
    expect(h.elementos().map((e) => e.texto)).toEqual(["a"]);
  });
});
