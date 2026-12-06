import { describe, it, expect } from "vitest";
import { validarEntrada } from "../agent-reach-comandos";

describe("agent-reach-comandos · validación de entrada", () => {
  it("valida una búsqueda válida", () => {
    expect(validarEntrada("q", "StarSeed OS")).toBeNull();
  });

  it("rechaza búsqueda vacía", () => {
    expect(validarEntrada("q", "  ")).toBe("Falta el argumento (url, repo o q).");
  });

  it("rechaza URL privada", () => {
    expect(validarEntrada("url", "http://localhost:8080")).toBe("No se leen hosts locales, privados ni de metadatos.");
  });

  it("rechaza URL inválida", () => {
    expect(validarEntrada("url", "not-a-url")).toBe("URL inválida.");
  });

  it("valida URL válida", () => {
    expect(validarEntrada("url", "https://starseed-os.vercel.app")).toBeNull();
  });
});
