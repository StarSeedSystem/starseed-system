import { describe, it, expect } from "vitest";
import { FICHA_HIGGSFIELD_CLI, STARSEED_LABS_REPO } from "../packages";
import { FICHAS_REPOS_OS } from "../repos-os";

const PAYLOAD = FICHA_HIGGSFIELD_CLI.payload;

function texto(valor: unknown): string {
  return typeof valor === "string" ? valor : "";
}

describe("Higgsfield CLI (HGF1129H)", () => {
  it("es la CLI oficial, con su versión, licencia y repositorio", () => {
    expect(FICHA_HIGGSFIELD_CLI.id).toBe("repo-higgsfield-cli");
    expect(FICHA_HIGGSFIELD_CLI.version).toBe("1.2.2");
    expect(PAYLOAD.oficial).toBe(true);
    expect(PAYLOAD.upstream).toBe("https://github.com/higgsfield-ai/cli");
    expect(PAYLOAD.npm).toBe("@higgsfield/cli");
    expect(PAYLOAD.licencia).toBe("MIT");
  });

  it("declara las seis plataformas: mac, linux y windows por x64 y arm64", () => {
    const plataformas = PAYLOAD.plataformas as Array<{ so: string; arch: string }>;
    const claves = plataformas.map((p) => `${p.so}-${p.arch}`).sort();
    expect(claves).toEqual(
      ["linux-arm64", "linux-x64", "mac-arm64", "mac-x64", "windows-arm64", "windows-x64"].sort(),
    );
  });

  it("instala por npm o por binario con sha256 de checksums.json", () => {
    const instalacion = PAYLOAD.instalacion as Record<string, string>;
    expect(instalacion.npm).toContain("npm install -g @higgsfield/cli");
    expect(texto(PAYLOAD.binario)).toBe("hf_<v>_<os>_<arch>.tar.gz");
    expect(texto(PAYLOAD.checksums)).toContain("checksums.json");
    expect(instalacion.binario).toContain("sha256");
    expect(instalacion.nodo).toContain("instalar_higgsfield.py");
  });

  it("tras instalar: guardia, auth login con túnel al 8765 y workspace set", () => {
    const pasos = (PAYLOAD.pasos as string[]).join(" | ");
    expect(pasos).toContain("guardia");
    expect(pasos).toContain("higgsfield auth login");
    expect(pasos).toContain("higgsfield workspace set");
    expect(pasos).toContain("8765");
    const login = PAYLOAD.login as Record<string, unknown>;
    expect(login.comando).toBe("higgsfield auth login");
    expect(login.puertoTunel).toBe(8765);
    expect(login.receta).toBe("hf-login-remoto.sh");
  });

  it("avisa de la aprobación de Maggasukha y no guarda credenciales ni correos", () => {
    expect(texto(PAYLOAD.aviso)).toContain("Maggasukha");
    expect(texto(PAYLOAD.aviso)).toContain("créditos");
    const textoFicha = JSON.stringify(FICHA_HIGGSFIELD_CLI);
    expect(textoFicha).not.toContain("HIGGSFIELD_API_KEY");
    expect(textoFicha).not.toMatch(/api[_-]?key/i);
    expect(textoFicha).not.toMatch(/@[a-z0-9.-]+\.[a-z]{2,}/i);
  });
});

describe("Blender y Poly Haven (HGF1129H)", () => {
  it("mantiene la ficha GPL existente y la enlaza a Poly Haven", () => {
    const blender = FICHAS_REPOS_OS.find((p) => p.id === "repo-blender");
    expect(blender).toBeDefined();
    expect(blender?.free).toBe(true);
    expect(texto(blender?.payload.licencia)).toContain("GPL-3.0-or-later");
    expect(blender?.payload.polyhaven).toBe("https://polyhaven.com");
    expect(texto(blender?.payload.note)).toContain("Poly Haven");
  });

  it("no duplica Blender ni ids en el catálogo de Labs", () => {
    const todos = STARSEED_LABS_REPO.packages;
    const ids = todos.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(todos.filter((p) => p.id === "repo-blender")).toHaveLength(1);
    expect(todos.filter((p) => /blender/i.test(p.name))).toHaveLength(1);
  });

  it("la ficha de Higgsfield aparece una sola vez en el catálogo", () => {
    const repetidas = STARSEED_LABS_REPO.packages.filter((p) => p.id === FICHA_HIGGSFIELD_CLI.id);
    expect(repetidas).toHaveLength(1);
  });
});
