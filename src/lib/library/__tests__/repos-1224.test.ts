// @vitest-environment node
/** HRV1224 · Las herramientas del vídeo que faltaban existen una sola vez, no se preinstalan y dicen lo que cuestan. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { RECOMMENDED_PACKAGE_IDS } from "../defaults-seed";
import { STARSEED_LABS_REPO } from "../packages";
import { LICENCIAS_VERIFICADAS_1224, TANDA_1224_FICHAS } from "../repos-1224";

describe("Biblioteca · tanda 1224", () => {
  it("cada ficha está una sola vez, sin preinstalarse y con licencia comprobada", () => {
    expect(TANDA_1224_FICHAS).toHaveLength(3);
    for (const f of TANDA_1224_FICHAS) {
      expect(STARSEED_LABS_REPO.packages.filter((p) => p.id === f.id)).toHaveLength(1);
      expect(RECOMMENDED_PACKAGE_IDS).not.toContain(f.id);
      expect(LICENCIAS_VERIFICADAS_1224[f.repo]).toContain(f.licencia);
      expect(f.aviso).toMatch(/solo registra la ficha/);
    }
  });

  it("las demás herramientas del vídeo ya tenían ficha en tandas anteriores y no se duplican", () => {
    const antes = ["1205", "1213"].map((t) => readFileSync(`config/repos-libreria-${t}.json`, "utf8").toLowerCase()).join();
    for (const repo of ["lemomo-ai/lemo-opuscar", "heygen-com/hyperframes", "affaan-m/ecc", "mvanhorn/last30days-skill",
      "obra/superpowers", "cathrynlavery/diagram-design", "stablyai/orca"]) {
      expect(antes, repo).toContain(`"${repo}"`);
      expect(TANDA_1224_FICHAS.map((f) => f.repo.toLowerCase())).not.toContain(repo);
    }
  });

  it("la auditoría completa avisa de su coste", () => {
    const f = TANDA_1224_FICHAS.find((x) => x.repo === "cloudflare/security-audit-skill");
    expect(f?.aviso).toMatch(/dólares.*aprobación/);
  });

  it("los iconos existen y la ruta de actualizaciones sigue la tanda", () => {
    const tienda = readFileSync("src/components/library/package-store.tsx", "utf8");
    const bloque = /const ICON_MAP[^=]*=\s*\{([\s\S]*?)\n\};/.exec(tienda)?.[1] ?? "";
    for (const f of TANDA_1224_FICHAS) expect(bloque).toMatch(new RegExp(`\\b${f.icono}\\b`));
    expect(readFileSync("src/app/api/library/actualizaciones/route.ts", "utf8")).toContain("...FICHAS_REPOS_1224,");
  });
});
