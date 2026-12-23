// @vitest-environment node
/** CMP1223A · Los motores para programas de otros sistemas existen, no se preinstalan solas y dicen sus límites. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { STARSEED_LABS_REPO, allPackages } from "../packages";
import { RECOMMENDED_PACKAGE_IDS } from "../defaults-seed";
import { LICENCIAS_VERIFICADAS_1223, TANDA_1223_FICHAS } from "../repos-1223";

describe("Biblioteca · tanda 1223", () => {
  it("cada ficha está una sola vez en el catálogo, sin preinstalarse, con licencia comprobada", () => {
    expect(TANDA_1223_FICHAS).toHaveLength(30);
    for (const f of TANDA_1223_FICHAS) {
      expect(STARSEED_LABS_REPO.packages.filter((p) => p.id === f.id)).toHaveLength(1);
      expect(RECOMMENDED_PACKAGE_IDS).not.toContain(f.id);
      expect(LICENCIAS_VERIFICADAS_1223[f.repo]).toContain(f.licencia);
      expect(f.aviso).toMatch(/solo registra la ficha/);
    }
  });

  it("los iconos existen en la tienda", () => {
    const tienda = readFileSync("src/components/library/package-store.tsx", "utf8");
    const bloque = /const ICON_MAP[^=]*=\s*\{([\s\S]*?)\n\};/.exec(tienda)?.[1] ?? "";
    for (const f of TANDA_1223_FICHAS) expect(bloque).toMatch(new RegExp(`\\b${f.icono}\\b`));
  });

  it("la página está en la Biblioteca y no se duplican los contenedores que ya tenían ficha", () => {
    expect(allPackages().find((p) => p.id === "app-otros-sistemas")?.payload?.route).toBe("/otros-sistemas");
    expect(TANDA_1223_FICHAS.map((f) => f.repo)).not.toContain("apple/container");
  });

  it("la ruta de actualizaciones sigue la tanda", () => {
    expect(readFileSync("src/app/api/library/actualizaciones/route.ts", "utf8")).toContain("...FICHAS_REPOS_1223,");
  });
});
