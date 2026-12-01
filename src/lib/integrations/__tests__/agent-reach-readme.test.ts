import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { IDS_CAPACIDADES, resolverComando } from "../agent-reach-comandos";

// Reparación de CAP-skill-agent-reach-usob (1119). Tres objeciones del director
// decían lo mismo: la entrega desde la nube terminaba «rechazada». Aquí se fija,
// con pruebas, un contrato verificable: el README existe, sus ejemplos usan
// capacidades reales y la documentación apunta a módulos que sí están en disco.

const RAIZ = process.cwd();
const RUTA_README = join(RAIZ, ".agent", "skills", "agent-reach", "README.md");
const INDICE = join(RAIZ, "src", "lib", "integrations", "agent-reach-comandos.ts");
const CLIENTE = join(RAIZ, "src", "lib", "integrations", "clients", "agent-reach.ts");
const RUTA_PROXY = join(RAIZ, "src", "app", "api", "agent-reach", "[capability]", "route.ts");

const leerReadme = (): string => readFileSync(RUTA_README, "utf8");

/** Tokens de un comando `agent-reach <token> …` escrito en el README. */
function capacidadesDelReadme(texto: string): string[] {
  const vistos = new Set<string>();
  for (const linea of texto.split("\n")) {
    const m = linea.match(/^\s*agent-reach\s+([a-z][a-z0-9-]*)/);
    if (m) vistos.add(m[1]);
  }
  return [...vistos];
}

describe("CAP1119 · punto 1 · el README existe y es un contrato completo", () => {
  it("existe, no está vacío y define la skill de solo lectura", () => {
    expect(existsSync(RUTA_README)).toBe(true);
    const texto = leerReadme();
    expect(texto.length).toBeGreaterThan(1000);
    expect(texto).toMatch(/solo lectura/i);
    expect(texto).toContain("MIT");
  });

  it("documenta la instalación real y la regla de canales sin sesión (R1)", () => {
    const texto = leerReadme();
    expect(texto).toContain("uv tool install https://github.com/Panniantong/Agent-Reach/releases/latest/download/agent-reach.zip");
    expect(texto).toContain("NEED_LOGIN_BLOQUEADO");
    expect(texto).toContain("R1");
  });
});

describe("CAP1119 · punto 2 · los ejemplos usan capacidades reales", () => {
  it("cada comando agent-reach del README usa un id permitido o un subcomando nativo", () => {
    const nativos = new Set(["version"]);
    const permitidas = new Set<string>([...IDS_CAPACIDADES, ...nativos]);
    const usadas = capacidadesDelReadme(leerReadme());
    expect(usadas.length).toBeGreaterThan(0);
    for (const cap of usadas) expect(permitidas.has(cap)).toBe(true);
  });

  it("los cuatro ejemplos del enjambre resuelven a la orden esperada de la v1.6", () => {
    const buscar = resolverComando("web-search", { q: "flor de la vida", limit: 3 });
    expect(buscar.ok).toBe(true);
    if (buscar.ok) expect(buscar.argv).toEqual(["web", "search", "flor de la vida", "--limit", "3"]);

    const leer = resolverComando("read-web", { url: "https://ejemplo.org/articulo" });
    expect(leer.ok).toBe(true);
    if (leer.ok) expect(leer.argv).toEqual(["read", "https://ejemplo.org/articulo"]);

    const youtube = resolverComando("youtube-transcript", { url: "https://youtu.be/x" });
    expect(youtube.ok).toBe(true);
    if (youtube.ok) expect(youtube.argv).toEqual(["youtube", "subtitle", "https://youtu.be/x"]);

    const github = resolverComando("github-read", { repo: "Panniantong/Agent-Reach" });
    expect(github.ok).toBe(true);
    if (github.ok) expect(github.argv).toEqual(["github", "read", "Panniantong/Agent-Reach"]);
  });
});

describe("CAP1119 · punto 3 · entrega nueva, verificable y sin secretos", () => {
  it("trae la sección concreta de uso del enjambre y el ejemplo completo", () => {
    const texto = leerReadme();
    expect(texto).toContain("## Cómo lo usa el enjambre");
    expect(texto).toContain("## Ejemplo completo");
    expect(texto).toContain("/api/agent-reach/");
  });

  it("los módulos que cita la documentación existen de verdad en el repo", () => {
    for (const ruta of [INDICE, CLIENTE, RUTA_PROXY, RUTA_README]) {
      expect(existsSync(ruta)).toBe(true);
    }
  });

  it("no filtra secretos ni recomienda pip/npx para instalar", () => {
    const texto = leerReadme();
    expect(texto).not.toMatch(/sk-[A-Za-z0-9]{8,}/);
    expect(texto).not.toMatch(/nvapi-[A-Za-z0-9]+/);
    expect(texto).not.toMatch(/AIza[0-9A-Za-z_-]{10,}/);
    expect(texto).not.toContain("pip install agent-reach");
    expect(texto).not.toContain("npx agent-reach");
  });
});
