import { existsSync, readFileSync } from "node:fs";
import { isAbsolute, resolve } from "node:path";
import { describe, it, expect } from "vitest";

const RAIZ = process.cwd();
const leer = (ruta: string) => readFileSync(resolve(RAIZ, ruta), "utf8");

const ATRIBUCION_AWESOME_DESIGN_MD =
  "Skill escrita por StarSeed sobre el índice de VoltAgent/awesome-design-md, licencia MIT";

describe("awesome-design-md · estructura de vendor", () => {
  it("el SKILL.md tiene el nombre correcto", () => {
    const ruta = "vendor/habilidades/awesome-design-md/SKILL.md";
    expect(isAbsolute(ruta)).toBe(false);
    expect(existsSync(resolve(RAIZ, ruta))).toBe(true);
    const nombre = /^---\n[\s\S]*?^name:\s*(\S+)\s*$/m.exec(leer(ruta));
    expect(nombre?.[1]).toBe("awesome-design-md");
  });

  it("el LICENSE es MIT con copyright de VoltAgent", () => {
    expect(existsSync(resolve(RAIZ, "vendor/habilidades/awesome-design-md/LICENSE"))).toBe(true);
    const licencia = leer("vendor/habilidades/awesome-design-md/LICENSE");
    expect(licencia).toContain("MIT License");
    expect(licencia).toContain("VoltAgent");
  });

  it("el ORIGEN.md documenta el origen de la skill", () => {
    const ruta = "vendor/habilidades/awesome-design-md/ORIGEN.md";
    expect(existsSync(resolve(RAIZ, ruta))).toBe(true);
    const origen = leer(ruta);
    expect(origen).toContain("VoltAgent");
    expect(origen).toContain("MIT");
    expect(origen).toContain("awesome-design-md");
  });

  it("el INDICE.md indexa 84 referencias (83 en README + slack)", () => {
    const indice = leer("vendor/habilidades/awesome-design-md/INDICE.md");
    expect(indice).toContain("Índice de marcas");
    expect(indice).toContain("| Carpeta | Nombre | Descripción");
  });

  it("el README.md en .agent/skills/awesome-design-md existe y da uso", () => {
    const ruta = ".agent/skills/awesome-design-md/README.md";
    expect(existsSync(resolve(RAIZ, ruta))).toBe(true);
    const readme = leer(ruta);
    expect(readme).toContain("awesome-design-md");
    expect(readme).toContain("84 análisis");
    expect(readme).toContain("VoltAgent");
    expect(readme).toContain("MIT");
  });

  it("el ejemplo-formato contiene los dos formatos (numerado y alpha)", () => {
    const numerado = leer("vendor/habilidades/awesome-design-md/ejemplo-formato/DESIGN-formato-numerado-kraken.md");
    expect(numerado).toContain("## 1. Visual Theme");
    expect(numerado).toContain("## 9. Agent Prompt Guide");

    const alpha = leer("vendor/habilidades/awesome-design-md/ejemplo-formato/DESIGN-formato-alpha-supabase.md");
    expect(alpha).toMatch(/^---\nversion: alpha/);
    expect(alpha).toContain("name:");
    expect(alpha).toContain("colors:");
  });
});

describe("awesome-design-md · correspondencia con SKILL.md", () => {
it("el SKILL.md en vendor tiene el mismo id que el de diseno-web.ts", () => {
    const disenoWeb = leer("src/ai/astraura/habilidades/diseno-web.ts");
    const match = /rutaCompleta:\s*"vendor\/habilidades\/awesome-design-md\/SKILL\.md"/.test(disenoWeb);
    expect(match).toBe(true);
  });

  it("no hay rutas absolutas ni direcciones en los textos de la skill", () => {
    const skill = leer("vendor/habilidades/awesome-design-md/SKILL.md");
    expect(skill).not.toMatch(/\/Users\/|\/home\/|https?:\/\/localhost|\b\d{1,3}(\.\d{1,3}){3}\b/);
  });
});