// @vitest-environment node
/** DSM1222 · Las fichas de DataSlayerMedia existen, no se preinstalan solas y dicen sus límites. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { STARSEED_LABS_REPO } from "../packages";
import { RECOMMENDED_PACKAGE_IDS } from "../defaults-seed";
import { FICHAS_REPOS_1222, LICENCIAS_VERIFICADAS_1222, TANDA_1222_FICHAS } from "../repos-1222";

describe("Biblioteca · tanda 1222", () => {
  it("cada ficha está una sola vez en el catálogo, sin preinstalarse, con licencia comprobada", () => {
    expect(TANDA_1222_FICHAS).toHaveLength(8);
    for (const f of TANDA_1222_FICHAS) {
      expect(STARSEED_LABS_REPO.packages.filter((p) => p.id === f.id)).toHaveLength(1);
      expect(RECOMMENDED_PACKAGE_IDS).not.toContain(f.id);
      expect(LICENCIAS_VERIFICADAS_1222[f.repo]).toContain(f.licencia);
      expect(f.aviso).toMatch(/solo registra la ficha/);
    }
  });

  it("los iconos existen en la tienda", () => {
    const tienda = readFileSync("src/components/library/package-store.tsx", "utf8");
    const bloque = /const ICON_MAP[^=]*=\s*\{([\s\S]*?)\n\};/.exec(tienda)?.[1] ?? "";
    for (const f of TANDA_1222_FICHAS) expect(bloque).toMatch(new RegExp(`\\b${f.icono}\\b`));
  });

  it("el motor Reticulum enlaza a su repo y dice qué no se confirmó", () => {
    const p = FICHAS_REPOS_1222.find((x) => x.id === "lib-kenakafrosty-prns")!;
    expect(p.payload?.upstream).toBe("https://github.com/KenAKAFrosty/Prns");
    expect(p.version).toBe("04ecaef");
    expect(String(p.payload?.aviso)).toMatch(/1\.6\.2 no se pudo confirmar/);
  });

  it("la ruta de actualizaciones sigue la tanda", () => {
    expect(readFileSync("src/app/api/library/actualizaciones/route.ts", "utf8")).toContain("...FICHAS_REPOS_1222,");
  });
});
