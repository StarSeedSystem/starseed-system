import { describe, it, expect } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";

// El test está en src/lib/integrations/__tests__/agent-reach-skill/
// El skill está en .agent/skills/agent-reach/ (subir 5 niveles: __tests__, agent-reach-skill, integrations, lib, src, luego .agent/skills/agent-reach)
const SKILL_ROOT = join(__dirname, "..", "..", "..", "..", "..", ".agent", "skills", "agent-reach");

describe("Agent-Reach Skill · Documentación y ejemplos para el enjambre", () => {
  describe("README.md existe y tiene estructura correcta", () => {
    const readmePath = join(SKILL_ROOT, "README.md");

    it("el archivo existe", () => {
      expect(existsSync(readmePath)).toBe(true);
    });

    it("contiene sección de instalación", () => {
      const content = readFileSync(readmePath, "utf-8");
      expect(content).toContain("## Instalación en la neurona");
      expect(content).toContain("uv tool install");
    });

    it("contiene sección de uso en el enjambre", () => {
      const content = readFileSync(readmePath, "utf-8");
      expect(content).toContain("## Uso en el enjambre");
      expect(content).toContain("web_search");
      expect(content).toContain("read_web");
      expect(content).toContain("read_youtube");
      expect(content).toContain("read_github");
    });

    it("lista las capacidades disponibles con ids exactos", () => {
      const content = readFileSync(readmePath, "utf-8");
      expect(content).toContain("web-search");
      expect(content).toContain("read-web");
      expect(content).toContain("youtube-transcript");
      expect(content).toContain("github-read");
      expect(content).toContain("health");
    });

    it("documenta canales con sesión bloqueados (R1)", () => {
      const content = readFileSync(readmePath, "utf-8");
      expect(content).toContain("NEED_LOGIN_BLOQUEADO");
      expect(content).toContain("reddit");
      expect(content).toContain("twitter");
    });

    it("referencia la integración con Aurora", () => {
      const content = readFileSync(readmePath, "utf-8");
      expect(content).toContain("web-senses");
      expect(content).toContain("aurora-tools");
      expect(content).toContain("skills.ts");
    });

    it("documenta validación y seguridad (SSRF, rate limit, timeout)", () => {
      const content = readFileSync(readmePath, "utf-8");
      expect(content).toContain("SSRF");
      expect(content).toContain("Rate limit");
      expect(content).toContain("Timeout");
    });

    it("muestra estructura de respuesta del proxy", () => {
      const content = readFileSync(readmePath, "utf-8");
      expect(content).toContain('"ok": true');
      expect(content).toContain('"ok": false');
      expect(content).toContain("NEED_SETUP");
      expect(content).toContain("TIMEOUT");
    });

    it("incluye ejemplo de prompt para agente del enjambre", () => {
      const content = readFileSync(readmePath, "utf-8");
      expect(content).toContain("Ejemplo de prompt");
      expect(content).toContain("web-senses");
    });

    it("lista archivos de la estructura del skill", () => {
      const content = readFileSync(readmePath, "utf-8");
      expect(content).toContain("examples/");
      expect(content).toContain("swarm-usage.ts");
      expect(content).toContain("aurora-prompt.md");
    });
  });

  describe("Ejemplo swarm-usage.ts existe y es válido", () => {
    const examplePath = join(SKILL_ROOT, "examples", "swarm-usage.ts");

    it("el archivo existe", () => {
      expect(existsSync(examplePath)).toBe(true);
    });

    it("importa las funciones del cliente", () => {
      const content = readFileSync(examplePath, "utf-8");
      expect(content).toContain("from \"@/lib/integrations/clients/agent-reach\"");
      expect(content).toContain("web_search");
      expect(content).toContain("read_web");
      expect(content).toContain("read_youtube");
      expect(content).toContain("read_github");
      expect(content).toContain("health");
    });

    it("define config IntegrationConfig", () => {
      const content = readFileSync(examplePath, "utf-8");
      expect(content).toContain("IntegrationConfig");
      expect(content).toContain("enabled: true");
    });

    it("tiene funciones de ejemplo para cada capacidad", () => {
      const content = readFileSync(examplePath, "utf-8");
      expect(content).toContain("ejemploBusqueda");
      expect(content).toContain("ejemploLecturaWeb");
      expect(content).toContain("ejemploYouTube");
      expect(content).toContain("ejemploGitHub");
      expect(content).toContain("ejemploSalud");
    });

    it("maneja ok y error en cada ejemplo", () => {
      const content = readFileSync(examplePath, "utf-8");
      expect(content).toContain("resultado.ok");
      expect(content).toContain("resultado.error");
      expect(content).toContain("resultado.data?.codigo");
      expect(content).toContain("resultado.data?.hint");
    });

    it("exporta las funciones de ejemplo", () => {
      const content = readFileSync(examplePath, "utf-8");
      expect(content).toContain("export { ejemploBusqueda");
    });
  });

  describe("Ejemplo aurora-prompt.md existe y documenta el prompt inyectado", () => {
    const promptPath = join(SKILL_ROOT, "examples", "aurora-prompt.md");

    it("el archivo existe", () => {
      expect(existsSync(promptPath)).toBe(true);
    });

    it("contiene el fragmento inyectado en Aurora", () => {
      const content = readFileSync(promptPath, "utf-8");
      expect(content).toContain("Tienes sentidos web");
      expect(content).toContain("No inventes fuentes");
    });

    it("lista las tools disponibles con parámetros", () => {
      const content = readFileSync(promptPath, "utf-8");
      expect(content).toContain("web_search");
      expect(content).toContain("read_web");
      expect(content).toContain("read_youtube");
      expect(content).toContain("read_github");
    });

    it("documenta manejo de errores con códigos", () => {
      const content = readFileSync(promptPath, "utf-8");
      expect(content).toContain("NEED_SETUP");
      expect(content).toContain("NEED_LOGIN");
      expect(content).toContain("UPSTREAM_BROKEN");
      expect(content).toContain("TIMEOUT");
      expect(content).toContain("RATE_LIMITED");
      expect(content).toContain("PLATFORM_BLOCKED");
      expect(content).toContain("BUSY");
      expect(content).toContain("NOT_FOUND");
      expect(content).toContain("BAD_INPUT");
    });

    it("incluye reglas de oro para Aurora", () => {
      const content = readFileSync(promptPath, "utf-8");
      expect(content).toContain("Nunca inventes fuentes");
      expect(content).toContain("Pide la URL cuando falte");
      expect(content).toContain("Solo lectura");
      expect(content).toContain("Cita tus fuentes");
    });

    it("documenta configuración en la neurona", () => {
      const content = readFileSync(promptPath, "utf-8");
      expect(content).toContain("uv tool install");
      expect(content).toContain("agent-reach version");
      expect(content).toContain("/api/agent-reach/health");
    });
  });

  describe("SKILL.md original sigue presente", () => {
    const skillPath = join(SKILL_ROOT, "SKILL.md");

    it("el archivo existe", () => {
      expect(existsSync(skillPath)).toBe(true);
    });

    it("contiene metadatos del skill", () => {
      const content = readFileSync(skillPath, "utf-8");
      expect(content).toContain("name: agent-reach");
      expect(content).toContain("version: \"1.6.0\"");
      expect(content).toContain("homepage: https://github.com/Panniantong/Agent-Reach");
    });

    it("documenta canales y acciones", () => {
      const content = readFileSync(skillPath, "utf-8");
      expect(content).toContain("bilibili");
      expect(content).toContain("github");
      expect(content).toContain("web");
      expect(content).toContain("youtube");
    });
  });

  describe("Archivos de referencia existen", () => {
    it("capabilities.md existe", () => {
      expect(existsSync(join(SKILL_ROOT, "references", "capabilities.md"))).toBe(true);
    });

    it("maintenance.md existe", () => {
      expect(existsSync(join(SKILL_ROOT, "references", "maintenance.md"))).toBe(true);
    });

    it("sessions.md existe", () => {
      expect(existsSync(join(SKILL_ROOT, "references", "sessions.md"))).toBe(true);
    });
  });
});