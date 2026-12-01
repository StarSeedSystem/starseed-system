import { describe, it, expect, beforeAll } from "vitest";
import * as fs from "fs";
import * as path from "path";

const SKILL_PATH = path.resolve(process.cwd(), ".agent/skills/awesome-design-md/SKILL.md");

describe("awesome-design-md SKILL.md - sección de uso", () => {
  let content: string;

  beforeAll(() => {
    content = fs.readFileSync(SKILL_PATH, "utf-8");
  });

  it("existe la sección '## Uso: ejemplos para el enjambre'", () => {
    expect(content).toContain("## Uso: ejemplos para el enjambre");
  });

  it("contiene Ejemplo 1: Leer referencias (Modo A)", () => {
    expect(content).toContain("### Ejemplo 1: Leer referencias para un panel de datos denso (Modo A)");
    expect(content).toContain("Modo A");
    expect(content).toContain("INDICE.md");
    expect(content).toContain("raw.githubusercontent.com");
    expect(content).toContain("120 palabras");
    expect(content).toContain("No tomar");
  });

  it("contiene Ejemplo 2: Escribir DESIGN.md (Modo B, formato numerado)", () => {
    expect(content).toContain("### Ejemplo 2: Escribir DESIGN.md del contexto");
    expect(content).toContain("Modo B");
    expect(content).toContain("formato numerado");
    expect(content).toContain("dna.json");
    expect(content).toContain("PROMPT.md");
    expect(content).toContain("nombre descriptivo");
    expect(content).toContain("inferido");
    expect(content).toContain("origen_adn");
    expect(content).toContain("registro_adn");
  });

  it("contiene Ejemplo 3: Validar DESIGN.md contra ADN (check.py)", () => {
    expect(content).toContain("### Ejemplo 3: Validar DESIGN.md contra ADN");
    expect(content).toContain("check.py");
    expect(content).toContain("paleta[]");
    expect(content).toContain("tipo.familias");
    expect(content).toContain("espacio");
    expect(content).toContain("superficie.elevacion");
    expect(content).toContain("prohibiciones[]");
    expect(content).toContain("jugada_rara");
  });

  it("contiene Ejemplo 4: Flujo completo en una ola", () => {
    expect(content).toContain("### Ejemplo 4: Flujo completo en una ola");
    expect(content).toContain("ola/nav-refs");
    expect(content).toContain("ola/hero-refs");
    expect(content).toContain("ola/design-base");
    expect(content).toContain("ola/design-salas");
    expect(content).toContain("ola/design-check");
    expect(content).toContain("Dependencias");
  });

  it("contiene Recordatorio de límites (reglas 5-6, 31-32)", () => {
    expect(content).toContain("### Recordatorio de límites");
    expect(content).toContain("raw.githubusercontent.com");
    expect(content).toContain("Máx. 3 marcas");
    expect(content).toContain("Solo la sección que se necesita");
    expect(content).toContain("El ADN manda");
    expect(content).toContain("check.py");
  });

  it("los ejemplos referencian correctamente las reglas del SKILL.md", () => {
    expect(content).toMatch(/líneas 62-74/);
    expect(content).toMatch(/reglas 5-6 y 31-32/);
  });

  it("formato de salida esperado incluye cabecera YAML y 9 secciones", () => {
    expect(content).toContain("origen_adn:");
    expect(content).toContain("registro_adn:");
    expect(content).toContain("formato: \"numerado\"");
    expect(content).toContain("Visual Theme & Atmosphere");
    expect(content).toContain("Color Palette & Roles");
  });

  it("salida esperada Modo A incluye campos requeridos", () => {
    expect(content).toContain("Qué resuelve");
    expect(content).toContain("Cómo");
    expect(content).toContain("Por qué funciona");
    expect(content).toContain("En StarSeed");
    expect(content).toContain("No tomar");
    expect(content).toContain("Síntesis para el agente");
  });
});