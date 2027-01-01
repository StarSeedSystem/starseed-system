// @vitest-environment node
/**
 * FOR1221A · FFS1221-25 · «Librería: Freefall original»
 * La ficha existe de verdad en el catálogo (StarSeed Labs), se siembra como preinstalada,
 * sigue sus releases (v*) y dice honestamente qué hace instalarla.
 */
import { IDS_SIEMBRA_APROBADAS } from "../repos-aprobadas";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { FICHAS_REPOS_1221, IDS_SIEMBRA_1221, TANDA_1221_FICHAS } from "../repos-1221";
import { STARSEED_LABS_REPO } from "../packages";
import { RECOMMENDED_PACKAGE_IDS, SEED_VERSION, selectSeedIds } from "../defaults-seed";

const ID = "lib-walidboulanouar-freefall";

describe("Biblioteca · Freefall original", () => {
  it("la ficha cruda dice MIT, v0.3.0, releases v*, preinstalada, y las plataformas reales", () => {
    const f = TANDA_1221_FICHAS.find((x) => x.id === ID)!;
    expect(f).toBeTruthy();
    expect(f.repo).toBe("walidboulanouar/freefall");
    expect(f.licencia).toBe("MIT");
    expect(f.version_actual).toBe("0.3.0");
    expect(f.canal).toBe("releases");
    expect(f.patron_tag).toBe("v*");
    expect(f.preinstalar).toBe("siempre");
    expect(f.requisitos?.so?.join(" ")).toMatch(/macOS 14\+ \(Apple silicon\)/);
    expect(f.requisitos?.so?.join(" ")).toMatch(/Windows \(MSI, vista previa/);
    expect(f.requisitos?.so?.join(" ")).toMatch(/Linux x86_64 \(AppImage, vista previa/);
    expect(f.requisitos?.fuente).toMatch(/Python 3\.11/);
    expect(f.requisitos?.fuente).toMatch(/MCP/);
    expect(f.area).toEqual(expect.arrayContaining(["astraura", "protomolecula", "mcp"]));
    expect(f.aviso).toMatch(/solo registra la ficha/);
  });

  it("aparece en el catálogo de StarSeed Labs con su papel y el enlace al repo", () => {
    const p = STARSEED_LABS_REPO.packages.find((x) => x.id === ID);
    expect(p).toBeTruthy();
    expect(FICHAS_REPOS_1221.map((x) => x.id)).toContain(ID);
    expect(p!.payload?.upstream).toBe("https://github.com/walidboulanouar/freefall");
    expect(p!.payload?.moduloDe).toEqual(["astraura", "protomolecula"]);
    expect(p!.payload?.integracionNativa).toBe("control-directo");
    expect(p!.description).toMatch(/motor alternativo en Mac y Linux/);
    expect(p!.description).toMatch(/servidor MCP para los directores de MetaGenesis/);
    expect(p!.comingSoon).toBeFalsy();
    // Una sola vez en el catálogo.
    expect(STARSEED_LABS_REPO.packages.filter((x) => x.id === ID)).toHaveLength(1);
  });

  it("la siembra v30 la ofrece a quien ya tenía la v29", () => {
    expect(IDS_SIEMBRA_1221).toEqual([ID]);
    expect(RECOMMENDED_PACKAGE_IDS).toContain(ID);
    expect(SEED_VERSION).toBe(31 + IDS_SIEMBRA_APROBADAS.length); // v31: Magnitude (REP1222A)
    const plan = selectSeedIds({
      currentVersion: 29,
      seedVersion: SEED_VERSION,
      recommendedIds: RECOMMENDED_PACKAGE_IDS,
      catalog: RECOMMENDED_PACKAGE_IDS.map((id) => ({ id })),
      alreadyOffered: RECOMMENDED_PACKAGE_IDS.filter((id) => id !== ID),
      installedIds: [],
    });
    expect(plan).toEqual([ID]);
  });

  it("la ruta de actualizaciones la sigue por su upstream", () => {
    const ruta = readFileSync("src/app/api/library/actualizaciones/route.ts", "utf8");
    expect(ruta).toMatch(/import \{ FICHAS_REPOS_1221 \} from "@\/lib\/library\/repos-1221"/);
    expect(ruta).toMatch(/\.\.\.fichas1213, \.\.\.FICHAS_REPOS_1221[,\]]/);
  });
});
