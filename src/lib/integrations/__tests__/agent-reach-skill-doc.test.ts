import { describe, it, expect } from "vitest";
import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";

// Reparación de CAP-skill-agent-reach-usob (CAP1119). Las tres objeciones del director
// dicen que la tarea se reabrió y se cerró sin entregable: la nube la rechazó dos veces
// y otra ola la dio por cerrada. Este test es la puerta que impide repetirlo: exige el
// README de la skill, un ejemplo de uso real y el respeto a R1 (sin sesión, sin secretos).
const RUTA = join(process.cwd(), ".agent", "skills", "agent-reach", "README.md");
const leer = (): string => readFileSync(RUTA, "utf8");

const bloquesDeCodigo = (texto: string): string[] =>
  [...texto.matchAll(/```[a-z]*\n([\s\S]*?)```/g)].map((m) => m[1]);

const CANALES_CON_SESION = [
  "reddit",
  "twitter",
  "linkedin",
  "facebook",
  "instagram",
  "xiaohongshu",
  "boss",
  "xueqiu",
];

describe("skill agent-reach · reparación CAP-skill-agent-reach-usob", () => {
  it("objeción 1 · el README existe y trae el entregable (la nube ya no la rechaza por vacía)", () => {
    expect(statSync(RUTA).size).toBeGreaterThan(1000);
    const texto = leer();
    expect(texto).toContain("# Agent Reach");
    expect(texto).toContain("solo lectura");
    expect(texto).toContain("SKILL.md");
  });

  it("objeción 2 · documenta el uso y trae un ejemplo ejecutable (no se cierra sin contenido)", () => {
    const texto = leer();
    expect(texto).toContain("## Ejemplo de uso");
    expect(texto).toContain("/api/agent-reach/");

    const codigo = bloquesDeCodigo(texto).join("\n");
    expect(codigo).toContain("agent-reach web search");
    expect(codigo).toContain("agent-reach read");
    expect(codigo).toContain("curl -sS -X POST");
    expect(codigo).toContain("webSearch(");

    for (const capacidad of [
      "web-search",
      "read-web",
      "youtube-transcript",
      "github-read",
      "bilibili",
      "health",
    ]) {
      expect(texto).toContain(`\`${capacidad}\``);
    }
  });

  it("objeción 3 · respeta R1 y no filtra secretos (otra ola no puede cerrarla sin cumplir)", () => {
    const texto = leer();
    expect(texto).toContain("NEED_LOGIN_BLOQUEADO");
    expect(texto).toContain("STARSEED_AGENT_REACH_LOGIN");
    expect(texto).toContain("$STARSEED_TOKEN");

    const patrones = [/sk-[A-Za-z0-9]{8,}/, /nvapi-[A-Za-z0-9]+/, /AIza[0-9A-Za-z_-]{10,}/, /hf_[A-Za-z0-9]{10,}/, /Bearer [A-Za-z0-9]{16,}/];
    for (const patron of patrones) expect(texto.match(patron)).toBeNull();

    const codigo = bloquesDeCodigo(texto).join("\n");
    for (const canal of CANALES_CON_SESION) {
      expect(codigo).not.toMatch(new RegExp(`agent-reach\\s+${canal}\\b`));
      expect(codigo).not.toContain(`/api/agent-reach/${canal}`);
    }
  });
});
