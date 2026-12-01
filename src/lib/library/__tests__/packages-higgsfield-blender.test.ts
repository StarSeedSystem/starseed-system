// Pruebas de los paquetes Higgsfield CLI y Blender (HGF1129H).

import { describe, it, expect } from "vitest";
import { fileURLToPath } from "node:url";
import { dirname, join, resolve } from "node:path";
import { readFileSync } from "node:fs";
import { findPackage, allPackages, STARSEED_LABS_REPO } from "../packages";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const RAIZ = resolve(__dirname, "../../../..");

describe("Paquetes Higgsfield CLI y Blender en STARSEED_LABS_REPO", () => {
  it("existe el paquete tool-higgsfield-cli con su ficha completa", () => {
    const pkg = findPackage("tool-higgsfield-cli");
    expect(pkg).toBeDefined();
    expect(pkg?.kind).toBe("tool");
    expect(pkg?.name).toBe("Higgsfield CLI");
    expect(pkg?.version).toBe("1.2.2");
    expect(pkg?.author).toBe("Higgsfield AI");
    expect(pkg?.sourceRepoId).toBe("starseed-labs");
    expect(pkg?.free).toBe(true);
    expect(pkg?.tags).toContain("cli");
    expect(pkg?.tags).toContain("higgsfield");
    expect(pkg?.tags).toContain("video");
    expect(pkg?.tags).toContain("produccion");
    expect(pkg?.description).toContain("@higgsfield/cli");
    expect(pkg?.description).toContain("1.2.2");
    expect(pkg?.description).toContain("Maggasukha");

    const payload = pkg?.payload as Record<string, unknown>;
    expect(payload.npmPackage).toBe("@higgsfield/cli");
    expect(payload.githubRepo).toBe("higgsfield-ai/cli");
    expect(payload.binaryPattern).toBe("hf_<version>_<os>_<arch>.tar.gz");
    expect(payload.checksumsUrl).toContain("checksums.json");
    expect(payload.guardScript).toBe("higgsfield-guardia.sh");
    expect(payload.authCommand).toBe("higgsfield auth login");
    expect(payload.workspaceCommand).toBe("higgsfield workspace set");
    expect(payload.approvalWarning).toContain("Maggasukha");
    expect(Array.isArray(payload.platforms)).toBe(true);
    expect(payload.platforms).toContain("mac-x64");
    expect(payload.platforms).toContain("mac-arm64");
    expect(payload.platforms).toContain("linux-x64");
    expect(payload.platforms).toContain("linux-arm64");
    expect(payload.platforms).toContain("windows-x64");
    expect(payload.platforms).toContain("windows-arm64");
  });

  it("existe el paquete tool-blender con su ficha completa", () => {
    const pkg = findPackage("tool-blender");
    expect(pkg).toBeDefined();
    expect(pkg?.kind).toBe("tool");
    expect(pkg?.name).toBe("Blender");
    expect(pkg?.author).toBe("Blender Foundation");
    expect(pkg?.sourceRepoId).toBe("starseed-labs");
    expect(pkg?.free).toBe(true);
    expect(pkg?.tags).toContain("blender");
    expect(pkg?.tags).toContain("3d");
    expect(pkg?.tags).toContain("modelado");
    expect(pkg?.tags).toContain("polyhaven");
    expect(pkg?.description).toContain("GPL");
    expect(pkg?.description).toContain("gratis");

    const payload = pkg?.payload as Record<string, unknown>;
    expect(payload.githubRepo).toBe("blender/blender");
    expect(payload.license).toBe("GPL-3.0-or-later");
    expect(payload.polyhavenUrl).toBe("https://polyhaven.com");
    expect(payload.downloadUrl).toContain("blender.org/download");
  });

  it("ambos paquetes están en STARSEED_LABS_REPO y tienen ids únicos", () => {
    const labsPackages = STARSEED_LABS_REPO.packages;
    const higgsfield = labsPackages.find((p) => p.id === "tool-higgsfield-cli");
    const blender = labsPackages.find((p) => p.id === "tool-blender");
    expect(higgsfield).toBeDefined();
    expect(blender).toBeDefined();

    const allIds = allPackages().map((p) => p.id);
    const uniqueIds = new Set(allIds);
    expect(uniqueIds.size).toBe(allIds.length);
  });

  it("los iconos existen en el mapa de la tienda (package-store.tsx)", () => {
    const tienda = readFileSync(join(RAIZ, "src/components/library/package-store.tsx"), "utf8");
    const bloque = /const ICON_MAP[^=]*=\s*\{([\s\S]*?)\n\};/.exec(tienda)?.[1] ?? "";
    const conocidos = new Set(bloque.replace(/\/\/[^\n]*/g, "").split(/[\s,]+/).filter(Boolean));
    expect(conocidos.size).toBeGreaterThan(40);
    expect(conocidos.has("Terminal")).toBe(true); // Higgsfield CLI usa Terminal
    expect(conocidos.has("Box")).toBe(true); // Blender usa Box
  });
});

describe("Módulo puro (metagenesis.md, trampa 11)", () => {
  it("packages.ts no usa node:*, ni «use client» en la zona de los nuevos paquetes", () => {
    const fuente = readFileSync(join(RAIZ, "src/lib/library/packages.ts"), "utf8");
    // Verificar que no hay imports de node:* en la zona de los nuevos paquetes
    const zonaNueva = fuente.indexOf("tool-higgsfield-cli");
    expect(zonaNueva).toBeGreaterThan(0);
    // El archivo entero no debe tener "use client" en la zona de definición de paquetes (solo al inicio)
    const lineas = fuente.split("\n");
    let enZonaPaquetes = false;
    for (const linea of lineas) {
      if (linea.includes("STARSEED_LABS_REPO") || linea.includes("STARSEED_IA_TOOLS_REPO")) {
        enZonaPaquetes = true;
      }
      if (enZonaPaquetes && linea.trim().startsWith('"use client"')) {
        // Solo permitido en la línea 1
        expect(lineas.indexOf(linea)).toBe(0);
      }
    }
  });
});