import { describe, it, expect } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";

const SKILL_ROOT = join(process.cwd(), ".agent/skills/agent-reach");

describe("Agent-Reach Skill · estructura y documentación (CAP1119)", () => {
  it("existe el directorio de la skill", () => {
    expect(existsSync(SKILL_ROOT)).toBe(true);
  });

  it("SKILL.md existe y no está vacío", () => {
    const path = join(SKILL_ROOT, "SKILL.md");
    expect(existsSync(path)).toBe(true);
    const content = readFileSync(path, "utf-8");
    expect(content.length).toBeGreaterThan(100);
    expect(content).toContain("agent-reach");
  });

  it("README.md existe y documenta uso y estructura", () => {
    const path = join(SKILL_ROOT, "README.md");
    expect(existsSync(path)).toBe(true);
    const content = readFileSync(path, "utf-8");
    expect(content.length).toBeGreaterThan(200);
    expect(content).toContain("Agent Reach");
    expect(content).toContain("Ejemplo de Uso");
    expect(content).toContain("web-search");
    expect(content).toContain("read-web");
    expect(content).toContain("youtube-transcript");
    expect(content).toContain("github-read");
  });

  it("carpeta references existe con archivos requeridos", () => {
    const refDir = join(SKILL_ROOT, "references");
    expect(existsSync(refDir)).toBe(true);
    expect(existsSync(join(refDir, "capabilities.md"))).toBe(true);
    expect(existsSync(join(refDir, "maintenance.md"))).toBe(true);
    expect(existsSync(join(refDir, "sessions.md"))).toBe(true);
  });

  it("LICENSE existe", () => {
    expect(existsSync(join(SKILL_ROOT, "LICENSE"))).toBe(true);
  });

  it("el cliente del proxy importa y exporta las funciones principales", async () => {
    const mod = await import("../clients/agent-reach");
    expect(typeof mod.web_search).toBe("function");
    expect(typeof mod.read_web).toBe("function");
    expect(typeof mod.read_youtube).toBe("function");
    expect(typeof mod.read_github).toBe("function");
    expect(typeof mod.read_reddit).toBe("function");
    expect(typeof mod.health).toBe("function");
    expect(typeof mod.interpretarRespuestaProxy).toBe("function");
    expect(typeof mod.interpretarSalud).toBe("function");
  });

  it("el módulo de comandos exporta IDs y resolución correcta", async () => {
    const mod = await import("../agent-reach-comandos");
    expect(Array.isArray(mod.IDS_CAPACIDADES)).toBe(true);
    expect(mod.IDS_CAPACIDADES.length).toBeGreaterThan(10);
    expect(mod.IDS_CAPACIDADES).toContain("web-search");
    expect(mod.IDS_CAPACIDADES).toContain("read-web");
    expect(mod.IDS_CAPACIDADES).toContain("youtube-transcript");
    expect(mod.IDS_CAPACIDADES).toContain("github-read");
    expect(mod.IDS_CAPACIDADES).toContain("health");
    expect(typeof mod.resolverComando).toBe("function");
    expect(typeof mod.validarEntrada).toBe("function");
    expect(typeof mod.leerSobre).toBe("function");
  });
});
