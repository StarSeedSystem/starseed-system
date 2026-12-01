import { describe, it, expect } from "vitest";
import {
  STARSEED_CORE_REPO,
  STARSEED_LABS_REPO,
  STARSEED_IA_TOOLS_REPO,
  STARSEED_AGENTS_REPO,
  STARSEED_THEMES_REPO,
  STARSEED_DESIGN_ELEMENTS_REPO,
  FONDO_SHADER_REPO,
} from "../packages";
import { FICHAS_REPOS_OS } from "../repos-os";
import { REPO_DECISIONES } from "../fuentes-decision";

/** Catálogo builtin completo (sin repos externos del usuario). */
const TODOS = [
  STARSEED_CORE_REPO,
  STARSEED_LABS_REPO,
  STARSEED_IA_TOOLS_REPO,
  STARSEED_AGENTS_REPO,
  STARSEED_THEMES_REPO,
  STARSEED_DESIGN_ELEMENTS_REPO,
  FONDO_SHADER_REPO,
  REPO_DECISIONES,
].flatMap((r) => r.packages);

const HF_ID = "herramienta-higgsfield-cli";
const hf = TODOS.find((p) => p.id === HF_ID)!;

describe("Biblioteca · Higgsfield CLI instalable en cualquier medio (HGF1129H)", () => {
  it("hay una sola ficha, oficial y en su versión 1.2.2", () => {
    expect(hf, "falta la ficha de Higgsfield CLI").toBeDefined();
    expect(TODOS.filter((p) => p.id === HF_ID)).toHaveLength(1);
    expect(hf.version).toBe("1.2.2");
    expect(hf.free).toBe(true);
    expect(hf.payload.upstream).toBe("https://github.com/higgsfield-ai/cli");
    expect(hf.payload.npm).toBe("@higgsfield/cli");
    expect(hf.payload.instaladorNodo).toBe("scripts/puente/instalar_higgsfield.py");
  });

  it("declara mac, linux y windows × x64 y arm64", () => {
    expect(hf.payload.soporta).toEqual([
      "mac-x64",
      "mac-arm64",
      "linux-x64",
      "linux-arm64",
      "windows-x64",
      "windows-arm64",
    ]);
  });

  it("instala por npm o por binario con sha256 de checksums.json", () => {
    const inst = hf.payload.instalacion as Record<string, unknown>;
    expect(String(inst.npm)).toContain("@higgsfield/cli@1.2.2");
    expect(String(inst.binario)).toBe("hf_<v>_<os>_<arch>.tar.gz");
    expect(String(inst.checksums)).toMatch(/checksums\.json/);
    expect(String(inst.sha256)).toMatch(/sha256/i);
  });
});

describe("Biblioteca · Higgsfield CLI · después de instalar", () => {
  it("activa la guardia, el login con túnel al puerto 8765 y el workspace", () => {
    const post = hf.payload.postinstalacion as Record<string, unknown>;
    expect(String(post.guardia)).toContain("deploy/nodo/higgsfield-guardia.sh");
    expect(String(post.login)).toMatch(/higgsfield auth login/);
    expect(String(post.login)).toMatch(/8765/);
    expect(String(post.tunel)).toMatch(/ssh -N -L 8765/);
    expect(String(post.workspace)).toMatch(/higgsfield workspace set/);
  });

  it("avisa que gastar créditos requiere la aprobación de Maggasukha", () => {
    expect(String(hf.payload.aviso)).toMatch(/gastar créditos requiere la aprobación de Maggasukha/i);
  });

  it("deja la sesión y los tokens fuera del repo", () => {
    expect(String(hf.payload.sesion)).toMatch(/~\/\.config\/higgsfield/);
    expect(String(hf.payload.sesion)).toMatch(/no se copian credenciales/i);
  });
});

describe("Biblioteca · Blender (gratis, GPL) enlazada a Poly Haven", () => {
  const blender = FICHAS_REPOS_OS.find((p) => p.id === "repo-blender")!;

  it("es una ficha gratis con licencia GPL-3.0-or-later", () => {
    expect(blender, "falta la ficha de Blender").toBeDefined();
    expect(blender.free).toBe(true);
    expect(String(blender.payload.licencia)).toMatch(/GPL-3\.0-or-later/);
  });

  it("enlaza Poly Haven (CC0) como fuente de texturas, HDRI y modelos", () => {
    expect(blender.payload.polyhaven).toBe("https://polyhaven.com");
    expect(String(blender.payload.polyhavenLicencia)).toMatch(/CC0/);
  });

  it("no duplica una segunda ficha de Blender en el catálogo", () => {
    const blenderFichas = TODOS.filter((p) => /(^|-)(blender)$/i.test(p.id));
    expect(blenderFichas.map((p) => p.id)).toEqual(["repo-blender"]);
  });
});

