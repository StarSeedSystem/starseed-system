import { describe, it, expect } from "vitest";
import { allPackages, findPackage } from "../packages";

const HIGGSFIELD = "herramienta-higgsfield-cli";
const POLYHAVEN = "recurso-polyhaven";

describe("Biblioteca · Higgsfield CLI instalable en cualquier medio (HGF1129H)", () => {
  it("existe una sola ficha oficial de la CLI, con su repo, npm y versión", () => {
    const coincidencias = allPackages().filter((p) => p.id === HIGGSFIELD);
    expect(coincidencias).toHaveLength(1);
    const p = coincidencias[0];
    expect(p.kind).toBe("tool");
    expect(p.name).toBe("Higgsfield CLI");
    expect(p.free).toBe(true);
    expect(p.version).toBe("1.2.2");
    expect(p.payload.oficial).toBe(true);
    expect(p.payload.githubRepo).toBe("higgsfield-ai/cli");
    expect(p.payload.externalUrl).toBe("https://github.com/higgsfield-ai/cli");
    expect(p.payload.npmPaquete).toBe("@higgsfield/cli");
    expect(String(p.payload.licencia)).toBe("MIT");
  });

  it("declara macOS, Linux y Windows en x64 y arm64 (las seis plataformas)", () => {
    const p = findPackage(HIGGSFIELD)!;
    const plataformas = p.payload.plataformas as string[];
    expect(plataformas).toEqual(expect.arrayContaining([
      "macos-x64", "macos-arm64",
      "linux-x64", "linux-arm64",
      "windows-x64", "windows-arm64",
    ]));
    expect(plataformas).toHaveLength(6);
  });

  it("instala por npm o por binario hf_<v>_<os>_<arch>.tar.gz con sha256 de checksums.json", () => {
    const p = findPackage(HIGGSFIELD)!;
    const inst = p.payload.instalacion as Record<string, unknown>;
    expect(String(inst.npm)).toContain("@higgsfield/cli@1.2.2");
    expect(String(inst.binario)).toBe("hf_1.2.2_<os>_<arch>.tar.gz");
    expect(String(inst.checksums)).toMatch(/checksums\.json/);
    expect(String(inst.sha256)).toMatch(/sha256/i);
    expect(String(inst.sha256)).toMatch(/checksums\.json/);
    expect(inst.sinSudo).toBe(true);
  });

  it("después de instalar: guardia, inicio de sesión por navegador/túnel 8765 y workspace", () => {
    const p = findPackage(HIGGSFIELD)!;
    const texto = (p.payload.despues as string[]).join(" · ");
    expect(texto).toMatch(/guardia/i);
    expect(texto).toContain("higgsfield auth login");
    expect(texto).toContain("higgsfield workspace set");
    expect(texto).toContain("8765");
    expect(texto).toMatch(/túnel/i);
  });

  it("avisa que gastar créditos requiere la aprobación de Maggasukha", () => {
    const p = findPackage(HIGGSFIELD)!;
    expect(String(p.payload.aviso)).toMatch(/gastar créditos requiere la aprobación de Maggasukha/i);
    expect(p.description).toMatch(/aprobación de Maggasukha/i);
  });
});

describe("Biblioteca · Blender enlazado a Poly Haven (HGF1129H)", () => {
  it("Blender ya existe (GPL) y queda enlazado a la ficha de Poly Haven", () => {
    const b = findPackage("repo-blender")!;
    expect(b).toBeDefined();
    expect(b.free).toBe(true);
    expect(String(b.payload.licencia)).toMatch(/GPL-3\.0-or-later/);
    expect(b.payload.polyhaven).toBe("https://polyhaven.com");
    expect(b.payload.polyhavenId).toBe(POLYHAVEN);
  });

  it("Poly Haven entra como recurso CC0 con su API y la vuelta a Blender", () => {
    const coincidencias = allPackages().filter((p) => p.id === POLYHAVEN);
    expect(coincidencias).toHaveLength(1);
    const p = coincidencias[0];
    expect(p.free).toBe(true);
    expect(p.payload.externalUrl).toBe("https://polyhaven.com");
    expect(p.payload.api).toBe("https://api.polyhaven.com");
    expect(String(p.payload.licencia)).toBe("CC0-1.0");
    expect(p.payload.enlazadaCon as string[]).toContain("repo-blender");
    expect(`${p.description} ${p.payload.note}`).toMatch(/texturas|HDRI|modelos/i);
  });

  it("no hay ids duplicados en todo el catálogo tras añadirlas", () => {
    const ids = allPackages().map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
