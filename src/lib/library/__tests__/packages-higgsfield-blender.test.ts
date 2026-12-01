import { describe, expect, it } from "vitest";

import {
  STARSEED_IA_TOOLS_REPO,
  STARSEED_LABS_REPO,
  VALID_KINDS,
  allPackages,
} from "../packages";

const CLI_ID = "iatool-higgsfield-cli";

const PLATAFORMAS = [
  ["macos", "x64"],
  ["macos", "arm64"],
  ["linux", "x64"],
  ["linux", "arm64"],
  ["windows", "x64"],
  ["windows", "arm64"],
] as const;

const CLI = STARSEED_IA_TOOLS_REPO.packages.find((p) => p.id === CLI_ID);

describe("HGF1129H · Higgsfield CLI instalable en cualquier medio", () => {
  it("existe una sola ficha, con la versión y el paquete npm oficiales", () => {
    expect(CLI, "falta la ficha de Higgsfield CLI").toBeDefined();
    expect(allPackages().filter((p) => p.id === CLI_ID)).toHaveLength(1);
    expect(CLI?.version).toBe("1.2.2");
    expect(CLI?.payload.npm).toBe("@higgsfield/cli");
    expect(CLI?.payload.githubRepo).toBe("higgsfield-ai/cli");
    expect(CLI?.payload.externalUrl).toBe("https://github.com/higgsfield-ai/cli");
    expect(CLI?.payload.licencia).toMatch(/MIT/);
    expect(VALID_KINDS).toContain(CLI?.kind);
    expect(CLI?.free).toBe(true);
  });

  it("declara las seis plataformas y el binario por versión, sistema y arquitectura", () => {
    const plataformas = CLI?.payload.plataformas as Array<{
      so: string;
      arch: string;
      binario: string;
    }>;
    expect(plataformas).toHaveLength(6);
    for (const [so, arch] of PLATAFORMAS) {
      const p = plataformas.find((x) => x.so === so && x.arch === arch);
      expect(p, `falta ${so}/${arch}`).toBeDefined();
      expect(p?.binario).toBe(`hf_1.2.2_${so}_${arch}.tar.gz`);
    }
  });

  it("se instala por npm o por binario y comprueba el sha256 de checksums.json", () => {
    const inst = CLI?.payload.instalacion as Record<string, unknown>;
    expect(String(inst.npm)).toContain("@higgsfield/cli@1.2.2");
    expect(inst.binario).toBe("hf_<v>_<os>_<arch>.tar.gz");
    expect(String(inst.checksums)).toMatch(/checksums\.json/);
    expect(String(inst.destino)).toMatch(/\.local\/bin\/higgsfield-cli/);
    expect(String(CLI?.payload.instaladorNodo)).toBe(
      "scripts/puente/instalar_higgsfield.py",
    );
    expect(String(CLI?.payload.guardia)).toBe("deploy/nodo/higgsfield-guardia.sh");
  });

  it("tras instalar: guardia, auth login con túnel al 8765 y workspace set", () => {
    const pasos = CLI?.payload.trasInstalar as string[];
    expect(Array.isArray(pasos)).toBe(true);
    const texto = pasos.join(" | ");
    expect(texto).toMatch(/guardia/i);
    expect(texto).toMatch(/higgsfield auth login/);
    expect(texto).toMatch(/8765/);
    expect(texto).toMatch(/higgsfield workspace set/);
  });

  it("avisa de que gastar créditos exige la aprobación de Maggasukha", () => {
    expect(String(CLI?.payload.aviso)).toMatch(/gastar créditos/i);
    expect(String(CLI?.payload.aviso)).toMatch(/Maggasukha/);
    expect(CLI?.payload.gastaCreditos).toBe(true);
  });
});

describe("HGF1129H · Blender con Poly Haven", () => {
  it("la ficha de Blender existe una sola vez, es gratis y GPL", () => {
    const blender = allPackages().filter((p) => p.id === "repo-blender");
    expect(blender).toHaveLength(1);
    expect(blender[0].free).toBe(true);
    expect(String(blender[0].payload.licencia)).toMatch(/GPL-3\.0-or-later/);
  });

  it("está enlazada a Poly Haven (CC0) como fuente de texturas, HDRI y modelos", () => {
    const blender = STARSEED_LABS_REPO.packages.find((p) => p.id === "repo-blender");
    expect(String(blender?.payload.polyhaven)).toBe("https://polyhaven.com");
    expect(String(blender?.payload.polyhavenLicencia)).toBe("CC0");
    expect(String(blender?.payload.polyhavenNota)).toMatch(/HDRI|texturas|modelos/i);
  });
});
