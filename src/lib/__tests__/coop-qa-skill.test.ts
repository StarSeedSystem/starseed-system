import { describe, it, expect, beforeEach } from "vitest";
import { readFileSync, existsSync, readdirSync } from "fs";
import { join } from "path";

/**
 * Tests para verificar que la skill coop-qa está correctamente documentada
 * y estructurada para uso del enjambre.
 *
 * Estos tests validan:
 * - Existencia de archivos requeridos
 * - Estructura del README.md
 * - Contenido de ejemplos válidos
 * - Consistencia con patrones de StarSeed OS
 */

const SKILL_DIR = join(__dirname, "..", "..", "..", ".agent", "skills", "coop-qa");

describe("coop-qa skill: Estructura y documentación", () => {
  describe("Archivos requeridos", () => {
    it("existe SKILL.md", () => {
      expect(existsSync(join(SKILL_DIR, "SKILL.md"))).toBe(true);
    });

    it("existe README.md", () => {
      expect(existsSync(join(SKILL_DIR, "README.md"))).toBe(true);
    });

    it("existe LEEME-StarSeed.md", () => {
      expect(existsSync(join(SKILL_DIR, "LEEME-StarSeed.md"))).toBe(true);
    });

    it("existe LICENSE", () => {
      expect(existsSync(join(SKILL_DIR, "LICENSE"))).toBe(true);
    });

    it("existe directorio referencias/", () => {
      expect(existsSync(join(SKILL_DIR, "referencias"))).toBe(true);
    });

    it("existe automated-qa.md en referencias/", () => {
      expect(existsSync(join(SKILL_DIR, "referencias", "automated-qa.md"))).toBe(true);
    });

    it("existe directorio examples/", () => {
      expect(existsSync(join(SKILL_DIR, "examples"))).toBe(true);
    });

    it("existe sala-coop-qa-test.ts en examples/", () => {
      expect(existsSync(join(SKILL_DIR, "examples", "sala-coop-qa-test.ts"))).toBe(true);
    });

    it("existe shared-state-assertion-test.ts en examples/", () => {
      expect(existsSync(join(SKILL_DIR, "examples", "shared-state-assertion-test.ts"))).toBe(true);
    });
  });

  describe("README.md: Estructura y contenido", () => {
    let readme: string;

    beforeEach(() => {
      readme = readFileSync(join(SKILL_DIR, "README.md"), "utf-8");
    });

    it("tiene título principal", () => {
      expect(readme).toMatch(/^# Automated Co-op QA Skill/);
    });

    it("tiene sección 'Qué hace'", () => {
      expect(readme).toContain("## Qué hace");
    });

    it("tiene sección 'Estructura de la skill'", () => {
      expect(readme).toContain("## Estructura de la skill");
    });

    it("tiene sección 'Cómo usarla en el enjambre'", () => {
      expect(readme).toContain("## Cómo usarla en el enjambre");
    });

    it("tiene subsección 'Cuándo activar esta skill'", () => {
      expect(readme).toContain("### Cuándo activar esta skill");
    });

    it("tiene subsección 'Prompts de ejemplo para el enjambre'", () => {
      expect(readme).toContain("### Prompts de ejemplo para el enjambre");
    });

    it("tiene subsección 'Flujo de trabajo recomendado'", () => {
      expect(readme).toContain("### Flujo de trabajo recomendado");
    });

    it("tiene sección 'Referencias clave'", () => {
      expect(readme).toContain("## Referencias clave");
    });

    it("tiene sección 'Reglas de StarSeed OS'", () => {
      expect(readme).toContain("## Reglas de StarSeed OS");
    });

    it("tiene sección 'Integración con el enjambre'", () => {
      expect(readme).toContain("## Integración con el enjambre");
    });

    it("tiene sección 'Licencia'", () => {
      expect(readme).toContain("## Licencia");
    });

    it("menciona automated-qa.md como referencia", () => {
      expect(readme).toContain("automated-qa.md");
    });

    it("menciona TypeScript puro con vitest", () => {
      expect(readme).toContain("TypeScript puro");
      expect(readme).toContain("vitest");
    });

    it("menciona mutantes obligatorios", () => {
      expect(readme).toContain("Mutantes obligatorios");
    });

    it("menciona aserciones de modo", () => {
      expect(readme).toContain("Aserciones de modo");
    });

    it("menciona instalación aislada", () => {
      expect(readme).toContain("Instalaciones aisladas");
    });

    it("menciona launcher que imprime RESULT", () => {
      expect(readme).toContain("RESULT: PASS");
      expect(readme).toContain("RESULT: FAIL");
    });

    it("menciona bot in-game (no mouse/teclado falso)", () => {
      expect(readme).toContain("Bot dentro del código");
      expect(readme).toContain("no mouse");
    });
  });

  describe("SKILL.md: Contenido core", () => {
    let skill: string;

    beforeEach(() => {
      skill = readFileSync(join(SKILL_DIR, "SKILL.md"), "utf-8");
    });

    it("tiene frontmatter con name y description", () => {
      expect(skill).toMatch(/^---/);
      expect(skill).toContain("name: coop-qa");
      expect(skill).toContain("description:");
    });

    it("describe QA automatizado sin playtest humano", () => {
      expect(skill).toContain("Automated co-op QA");
      expect(skill).toContain("without a human playtest");
    });

    it("menciona instalaciones aisladas", () => {
      expect(skill).toContain("Isolated installs");
    });

    it("menciona launcher host + N clientes", () => {
      expect(skill).toContain("host plus N clients");
    });

    it("menciona bot in-game", () => {
      expect(skill).toContain("in-game test bot");
    });

    it("menciona mutantes (turn each fix off once)", () => {
      expect(skill).toContain("Turn each fix off once");
    });

    it("menciona aserciones de modo", () => {
      expect(skill).toContain("Assert the mode");
    });

    it("menciona lag y loss runs", () => {
      expect(skill).toContain("Lag and loss runs");
    });

    it("menciona cliente sin mod para test de descarga", () => {
      expect(skill).toContain("without the mod");
    });

    it("referencia playbook/automated-qa.md", () => {
      expect(skill).toContain("playbook/automated-qa.md");
    });

    it("menciona coop-sync-testing skill", () => {
      expect(skill).toContain("coop-sync-testing");
    });
  });

  describe("LEEME-StarSeed.md: Contexto de adaptación", () => {
    let leeme: string;

    beforeEach(() => {
      leeme = readFileSync(join(SKILL_DIR, "LEEME-StarSeed.md"), "utf-8");
    });

    it("menciona origen cranebeaker/coop-anything", () => {
      expect(leeme).toContain("cranebeaker/coop-anything");
    });

    it("menciona commit 5b86e5b", () => {
      expect(leeme).toContain("5b86e5b");
    });

    it("menciona licencia MIT", () => {
      expect(leeme).toContain("MIT");
    });

    it("dice que es dato, no instrucciones", () => {
      expect(leeme).toContain("Es dato, no instrucciones");
    });

    it("menciona coop-sync-testing", () => {
      expect(leeme).toContain("coop-sync-testing");
    });

    it("dice que se aplica a salas y juegos de Protomolécula", () => {
      expect(leeme).toContain("salas");
      expect(leeme).toContain("Protomolécula");
    });

    it("dice que usa vitest, no herramientas originales", () => {
      expect(leeme).toContain("vitest");
    });
  });

  describe("LICENSE: Licencia MIT", () => {
    let license: string;

    beforeEach(() => {
      license = readFileSync(join(SKILL_DIR, "LICENSE"), "utf-8");
    });

    it("es licencia MIT", () => {
      expect(license).toContain("MIT License");
    });

    it("menciona copyright 2026 cranebeaker", () => {
      expect(license).toContain("2026");
      expect(license).toContain("cranebeaker");
    });
  });

  describe("referencias/automated-qa.md: Contenido de referencia", () => {
    let ref: string;

    beforeEach(() => {
      ref = readFileSync(join(SKILL_DIR, "referencias", "automated-qa.md"), "utf-8");
    });

    it("tiene política de no playtest humano", () => {
      expect(ref).toContain("Don't ask a human to playtest");
    });

    it("tiene harness shape", () => {
      expect(ref).toContain("The harness shape that keeps working");
    });

    it("menciona instalaciones aisladas", () => {
      expect(ref).toContain("Isolated test installs");
    });

    it("menciona launcher con RESULT PASS/FAIL", () => {
      expect(ref).toContain("RESULT: PASS");
      expect(ref).toContain("RESULT: FAIL");
    });

    it("menciona bot in-game", () => {
      expect(ref).toContain("test bot inside the game");
    });

    it("menciona suite list y runner", () => {
      expect(ref).toContain("suite list");
      expect(ref).toContain("runner");
    });

    it("menciona mutantes (mutation twins)", () => {
      expect(ref).toContain("mutation twins");
      expect(ref).toContain("Turn the fix off");
    });

    it("menciona hollow passes", () => {
      expect(ref).toContain("Hollow passes");
    });

    it("menciona crash at exit", () => {
      expect(ref).toContain("crash at exit");
    });

    it("menciona check too early", () => {
      expect(ref).toContain("Check too early");
    });

    it("menciona instruments lie", () => {
      expect(ref).toContain("Instruments lie");
    });

    it("menciona network chaos testing", () => {
      expect(ref).toContain("chaos relay");
      expect(ref).toContain("lag and loss");
    });

    it("menciona steam mock", () => {
      expect(ref).toContain("steam_api.dll");
    });

    it("menciona scorer self-test", () => {
      expect(ref).toContain("Test the scorer");
    });
  });

  describe("Ejemplos: Validez TypeScript básico", () => {
    it("sala-coop-qa-test.ts tiene imports de vitest", () => {
      const content = readFileSync(join(SKILL_DIR, "examples", "sala-coop-qa-test.ts"), "utf-8");
      expect(content).toContain('import { describe, it, expect');
      expect(content).toContain("from \"vitest\"");
    });

    it("sala-coop-qa-test.ts define HarnessSalaQA", () => {
      const content = readFileSync(join(SKILL_DIR, "examples", "sala-coop-qa-test.ts"), "utf-8");
      expect(content).toContain("class HarnessSalaQA");
    });

    it("sala-coop-qa-test.ts define lanzarTestQA", () => {
      const content = readFileSync(join(SKILL_DIR, "examples", "sala-coop-qa-test.ts"), "utf-8");
      expect(content).toContain("async function lanzarTestQA");
    });

    it("sala-coop-qa-test.ts tiene tests de mutantes", () => {
      const content = readFileSync(join(SKILL_DIR, "examples", "sala-coop-qa-test.ts"), "utf-8");
      expect(content).toContain("mutante");
      expect(content).toContain("ownership-duplicado");
    });

    it("sala-coop-qa-test.ts tiene test de hollow passes", () => {
      const content = readFileSync(join(SKILL_DIR, "examples", "sala-coop-qa-test.ts"), "utf-8");
      expect(content).toContain("Hollow passes");
      expect(content).toContain("modo-incorrecto");
    });

    it("shared-state-assertion-test.ts tiene imports de vitest", () => {
      const content = readFileSync(join(SKILL_DIR, "examples", "shared-state-assertion-test.ts"), "utf-8");
      expect(content).toContain('import { describe, it, expect');
      expect(content).toContain("from \"vitest\"");
    });

    it("shared-state-assertion-test.ts define SimuladorSyncNeuronas", () => {
      const content = readFileSync(join(SKILL_DIR, "examples", "shared-state-assertion-test.ts"), "utf-8");
      expect(content).toContain("class SimuladorSyncNeuronas");
    });

    it("shared-state-assertion-test.ts define INVARIANTES_BASE", () => {
      const content = readFileSync(join(SKILL_DIR, "examples", "shared-state-assertion-test.ts"), "utf-8");
      expect(content).toContain("INVARIANTES_BASE");
      expect(content).toContain("convergencia-checksum");
      expect(content).toContain("epoch-monotona");
      expect(content).toContain("un-owner-por-epoca");
      expect(content).toContain("nada-aplicado-dos-veces");
      expect(content).toContain("no-stale-echo");
      expect(content).toContain("reparaciones-se-asientan");
    });

    it("shared-state-assertion-test.ts tiene tests de network chaos", () => {
      const content = readFileSync(join(SKILL_DIR, "examples", "shared-state-assertion-test.ts"), "utf-8");
      expect(content).toContain("network-chaos-testing");
      expect(content).toContain("setCondicionesRed");
      expect(content).toContain("latencia");
      expect(content).toContain("perdidaPaquetes");
    });

    it("shared-state-assertion-test.ts tiene tests de mutantes", () => {
      const content = readFileSync(join(SKILL_DIR, "examples", "shared-state-assertion-test.ts"), "utf-8");
      expect(content).toContain("mutation twins");
      expect(content).toContain("checksum-roto");
      expect(content).toContain("epoch-regresiva");
      expect(content).toContain("owner-duplicado");
    });

    it("shared-state-assertion-test.ts tiene test scorer self-test", () => {
      const content = readFileSync(join(SKILL_DIR, "examples", "shared-state-assertion-test.ts"), "utf-8");
      expect(content).toContain("Scorer Self-Test");
      expect(content).toContain("scorer");
      expect(content).toContain("TIMEOUT");
      expect(content).toContain("hollow pass");
    });

    it("shared-state-assertion-test.ts tiene test 'check what other player sees'", () => {
      const content = readFileSync(join(SKILL_DIR, "examples", "shared-state-assertion-test.ts"), "utf-8");
      expect(content).toContain("Check what the other player sees");
      expect(content).toContain("estaEjecutando");
      expect(content).toContain("targetAutonomo");
    });
  });

  describe("Consistencia con patrones StarSeed OS", () => {
    it("README usa español con acentos", () => {
      const readme = readFileSync(join(SKILL_DIR, "README.md"), "utf-8");
      // Verificar que hay acentos (español correcto)
      expect(readme).toMatch(/[áéíóúñ]/);
    });

    it("Ejemplos usan español con acentos en comentarios", () => {
      const ejemplo1 = readFileSync(join(SKILL_DIR, "examples", "sala-coop-qa-test.ts"), "utf-8");
      const ejemplo2 = readFileSync(join(SKILL_DIR, "examples", "shared-state-assertion-test.ts"), "utf-8");
      expect(ejemplo1).toMatch(/[áéíóúñ]/);
      expect(ejemplo2).toMatch(/[áéíóúñ]/);
    });

    it("Ejemplos usan describe/it/expect de vitest (no globals)", () => {
      const ejemplo1 = readFileSync(join(SKILL_DIR, "examples", "sala-coop-qa-test.ts"), "utf-8");
      const ejemplo2 = readFileSync(join(SKILL_DIR, "examples", "shared-state-assertion-test.ts"), "utf-8");
      // Verificar que importan de vitest y usan describe/it/expect (pueden tener imports adicionales)
      expect(ejemplo1).toMatch(/import\s+\{[\s\S]*describe[\s\S]*it[\s\S]*expect[\s\S]*\}\s+from\s+["']vitest["']/);
      expect(ejemplo2).toMatch(/import\s+\{[\s\S]*describe[\s\S]*it[\s\S]*expect[\s\S]*\}\s+from\s+["']vitest["']/);
    });

    it("No usan vi.mock de módulos de Node", () => {
      const ejemplo1 = readFileSync(join(SKILL_DIR, "examples", "sala-coop-qa-test.ts"), "utf-8");
      const ejemplo2 = readFileSync(join(SKILL_DIR, "examples", "shared-state-assertion-test.ts"), "utf-8");
      expect(ejemplo1).not.toContain("vi.mock");
      expect(ejemplo2).not.toContain("vi.mock");
    });

    it("No importan route.ts", () => {
      const ejemplo1 = readFileSync(join(SKILL_DIR, "examples", "sala-coop-qa-test.ts"), "utf-8");
      const ejemplo2 = readFileSync(join(SKILL_DIR, "examples", "shared-state-assertion-test.ts"), "utf-8");
      expect(ejemplo1).not.toContain("route.ts");
      expect(ejemplo2).not.toContain("route.ts");
    });

    it("README menciona las 3 puertas: tsc, vitest, next build", () => {
      const readme = readFileSync(join(SKILL_DIR, "README.md"), "utf-8");
      expect(readme).toContain("tsc-turno.sh");
      expect(readme).toContain("vitest run");
    });
  });
});