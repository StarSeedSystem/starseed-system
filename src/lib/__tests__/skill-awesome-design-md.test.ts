import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";

const SKILL_DIR = ".agent/skills/awesome-design-md";
const REQUIRED_FILES = [
  "SKILL.md",
  "INDICE.md",
  "LICENSE",
  "ORIGEN.md",
  "STARSEED.md",
];

const OPTIONAL_FORMATS = ["DESIGN-formato-numerado-kraken.md", "DESIGN-formato-alpha-supabase.md"];

describe("awesome-design-md skill", () => {
  it("existe el directorio de la skill", () => {
    const stat = statSync(SKILL_DIR, { throwIfNoEntry: false });
    expect(stat?.isDirectory()).toBe(true);
  });

  it("tiene todos los archivos requeridos", () => {
    for (const file of REQUIRED_FILES) {
      const fullPath = path.join(SKILL_DIR, file);
      const content = readFileSync(fullPath, "utf8");
      expect(content.length, `El archivo ${file} no debe estar vacío`).toBeGreaterThan(0);
    }
  });

  it("SKILL.md tiene estructura correcta", () => {
    const content = readFileSync(path.join(SKILL_DIR, "SKILL.md"), "utf8");
    expect(content).toContain("name:");
    expect(content).toContain("description:");
    expect(content).toContain("## Reglas que no se rompen");
    expect(content).toContain("## Modo A: leer referencias");
    expect(content).toContain("## Modo B: escribir el DESIGN.md");
  });

  it("SKILL.md no da instrucciones para claves ni rutas del disco", () => {
    const content = readFileSync(path.join(SKILL_DIR, "SKILL.md"), "utf8");
    expect(content).not.toMatch(/[A-Z0-9]{20,}|ghp_[a-zA-Z0-9]{36}|eyJ[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+/);
  });

  it("ORIGEN.md documenta el origen del repo VoltAgent", () => {
    const content = readFileSync(path.join(SKILL_DIR, "ORIGEN.md"), "utf8");
    expect(content).toContain("VoltAgent");
    expect(content).toContain("MIT");
    expect(content).toContain("DESIGN.md");
  });

  it("INDICE.md lista marcas por categoría", () => {
    const content = readFileSync(path.join(SKILL_DIR, "INDICE.md"), "utf8");
    expect(content).toContain("## AI & LLM Platforms");
    expect(content).toContain("## Developer Tools & IDEs");
    expect(content).toContain("## Backend, Database & DevOps");
    expect(content).toMatch(/\| `[a-z]+` \|/);
  });

  it("STARSEED.md explica la integración en el proyecto", () => {
    const content = readFileSync(path.join(SKILL_DIR, "STARSEED.md"), "utf8");
    expect(content).toContain("Para qué sirve");
    expect(content).toContain("Riesgos de marca");
    expect(content).toContain("Dónde se usa");
  });

  it("referencias.md incluye awesome-design-md en la lista de skills", () => {
    const content = readFileSync("memory/diseno/referencias.md", "utf8");
    expect(content).toContain("awesome-design-md");
  });

  it("el SKILL.md prohíbe copiar la identidad de marcas de terceros", () => {
    const content = readFileSync(path.join(SKILL_DIR, "SKILL.md"), "utf8");
    expect(content.toLowerCase()).toMatch(/se estudian patrones, no marcas|se estudian patrones, no identidades/i);
  });

  it("el SKILL.md especifica que se leen referencias por HTTPS, no se clona", () => {
    const content = readFileSync(path.join(SKILL_DIR, "SKILL.md"), "utf8");
    expect(content).toMatch(/Solo lectura por HTTPS|raw\.githubusercontent\.com/i);
  });
});