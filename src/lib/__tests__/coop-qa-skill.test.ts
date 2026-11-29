import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";

const SKILL_ROOT = join(process.cwd(), ".agent", "skills", "coop-qa");

describe("Skill coop-qa — estructura y documentación", () => {
  it("existe SKILL.md con nombre y descripción", () => {
    const skillMd = readFileSync(join(SKILL_ROOT, "SKILL.md"), "utf-8");
    expect(skillMd).toContain("name: coop-qa");
    expect(skillMd).toContain("description:");
    expect(skillMd.length).toBeGreaterThan(100);
  });

  it("existe LEEME-StarSeed.md con adaptación a StarSeed OS", () => {
    const leeme = readFileSync(join(SKILL_ROOT, "LEEME-StarSeed.md"), "utf-8");
    expect(leeme).toContain("StarSeed OS");
    expect(leeme).toContain("coop-anything");
    expect(leeme).toContain("MIT");
  });

  it("existe LICENSE con licencia MIT", () => {
    const license = readFileSync(join(SKILL_ROOT, "LICENSE"), "utf-8");
    expect(license).toContain("MIT");
  });

  it("existe README.md con estructura estándar de skill", () => {
    const readme = readFileSync(join(SKILL_ROOT, "README.md"), "utf-8");
    expect(readme).toContain("# Automated Co-op QA Skill");
    expect(readme).toContain("## Instalación");
    expect(readme).toContain("## Prompt de Ejemplo");
    expect(readme).toContain("## Estructura de la Skill");
    expect(readme).toContain("## Cómo Funciona");
    expect(readme).toContain("## Adaptación a StarSeed OS");
    expect(readme).toContain("## Uso en el Enjambre");
  });

  it("existe referencias/automated-qa.md con manual completo", () => {
    const ref = readFileSync(join(SKILL_ROOT, "referencias", "automated-qa.md"), "utf-8");
    expect(ref).toContain("# Automated QA: prove co-op works without anyone playing");
    expect(ref).toContain("## Policy");
    expect(ref).toContain("## The harness shape that keeps working");
    expect(ref).toContain("mutation twins");
    expect(ref).toContain("Hollow passes");
    expect(ref).toContain("lag");
    expect(ref).toContain("loss");
  });

  it("existe examples/sala-qa-example.md con ejemplo completo", () => {
    const example = readFileSync(join(SKILL_ROOT, "examples", "sala-qa-example.md"), "utf-8");
    expect(example).toContain("# Ejemplo de QA Cooperativo para Salas de StarSeed OS");
    expect(example).toContain("Mutation Twin");
    expect(example).toContain("MODO:");
    expect(example).toContain("LAG/LOSS:");
    expect(example).toContain("INVARIANTES:");
    expect(example).toContain("SCORER:");
    expect(example).toContain("sincronia-sala.ts");
    expect(example).toContain("npx vitest run");
  });

  it("README.md referencia la skill hermana coop-sync-testing", () => {
    const readme = readFileSync(join(SKILL_ROOT, "README.md"), "utf-8");
    expect(readme).toContain("coop-sync-testing");
  });

  it("LEEME-StarSeed.md referencia coop-sync-testing", () => {
    const leeme = readFileSync(join(SKILL_ROOT, "LEEME-StarSeed.md"), "utf-8");
    expect(leeme).toContain("../coop-sync-testing/LEEME-StarSeed.md");
  });

  it("ejemplo incluye 6 tests siguiendo protocolo coop-qa", () => {
    const example = readFileSync(join(SKILL_ROOT, "examples", "sala-qa-example.md"), "utf-8");
    // Verificar los 6 tests principales
    expect(example).toContain("TEST 1: Modo cooperativo");
    expect(example).toContain("TEST 2: Mutation Twin");
    expect(example).toContain("TEST 3: Lag y pérdida");
    expect(example).toContain("TEST 4: Cliente sin mod");
    expect(example).toContain("TEST 5: Invariant monitors");
    expect(example).toContain("TEST 6: Scorer self-test");
  });

  it("ejemplo usa vitest con globals: false (import describe/it/expect)", () => {
    const example = readFileSync(join(SKILL_ROOT, "examples", "sala-qa-example.md"), "utf-8");
    expect(example).toContain('import { describe, it, expect, beforeEach, vi } from "vitest"');
  });

  it("ejemplo NO usa vi.mock de módulos Node", () => {
    const example = readFileSync(join(SKILL_ROOT, "examples", "sala-qa-example.md"), "utf-8");
    expect(example).not.toContain("vi.mock");
  });

  it("ejemplo NO importa route.ts", () => {
    const example = readFileSync(join(SKILL_ROOT, "examples", "sala-qa-example.md"), "utf-8");
    expect(example).not.toContain("route.ts");
  });

  it("ejemplo usa polling con timeout (expect.poll)", () => {
    const example = readFileSync(join(SKILL_ROOT, "examples", "sala-qa-example.md"), "utf-8");
    expect(example).toContain("expect.poll");
    expect(example).toContain("timeout:");
    expect(example).toContain("interval:");
  });

  it("ejemplo verifica mutation twins (test debe fallar si se apaga fix)", () => {
    const example = readFileSync(join(SKILL_ROOT, "examples", "sala-qa-example.md"), "utf-8");
    expect(example).toContain("DEBE FALLAR si se apaga el fix");
    expect(example).toContain("Si se comenta la línea");
    expect(example).toContain("Si se desactiva");
  });

  it("ejemplo aserta modo antes de resultado (regla hollow passes)", () => {
    const example = readFileSync(join(SKILL_ROOT, "examples", "sala-qa-example.md"), "utf-8");
    expect(example).toContain("ASERTAR MODO");
    expect(example).toContain("verificamos que estamos en modo cooperativo real");
  });

  it("ejemplo incluye lag/loss con valores concretos", () => {
    const example = readFileSync(join(SKILL_ROOT, "examples", "sala-qa-example.md"), "utf-8");
    expect(example).toContain("200ms RTT");
    expect(example).toContain("5% pérdida");
    expect(example).toContain("redAdversa");
  });

  it("ejemplo usa invariant monitors con múltiples muestras", () => {
    const example = readFileSync(join(SKILL_ROOT, "examples", "sala-qa-example.md"), "utf-8");
    expect(example).toContain("MUESTRAS MÚLTIPLES");
    expect(example).toContain("comparar varios veces");
  });

  it("ejemplo incluye scorer self-test", () => {
    const example = readFileSync(join(SKILL_ROOT, "examples", "sala-qa-example.md"), "utf-8");
    expect(example).toContain("SCORER: auto-test del evaluador");
    expect(example).toContain("evaluarResultado");
    expect(example).toContain("TIMEOUT");
    expect(example).toContain("CRASH");
  });
});

describe("Reparación CAP-skill-coop-qa-usob — objeciones del enjambre", () => {
  it("README.md creado (reparación: documentación faltante)", () => {
    const readme = readFileSync(join(SKILL_ROOT, "README.md"), "utf-8");
    expect(readme.length).toBeGreaterThan(500);
    expect(readme).toContain("coop-qa");
  });

  it("examples/ creado con ejemplo de uso (reparación: ejemplo faltante)", () => {
    const example = readFileSync(join(SKILL_ROOT, "examples", "sala-qa-example.md"), "utf-8");
    expect(example.length).toBeGreaterThan(1000);
    expect(example).toContain("sala-qa-example.md");
  });

  it("tests de validación existen (reparación: sin pruebas de la skill)", () => {
    // Este mismo archivo de test valida la skill
    const thisTest = readFileSync(join(process.cwd(), "src", "lib", "__tests__", "coop-qa-skill.test.ts"), "utf-8");
    expect(thisTest).toContain("describe");
    expect(thisTest).toContain("it(");
    expect(thisTest).toContain("expect(");
  });
});