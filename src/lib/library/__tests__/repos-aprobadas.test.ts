import { describe, expect, it } from "vitest";
import { STARSEED_LABS_REPO } from "../packages";
import { RECOMMENDED_PACKAGE_IDS } from "../defaults-seed";
import { APROBADAS_FICHAS, FICHAS_REPOS_APROBADAS } from "../repos-aprobadas";

describe("repositorios aprobados uno a uno (REP0101)", () => {
  it("cada ficha añadida es correcta, única y viene de serie", () => {
    const ids = STARSEED_LABS_REPO.packages.map((p) => p.id);
    for (const f of APROBADAS_FICHAS) {
      expect(f.id).toMatch(/^lib-[a-z0-9-]+$/);
      expect(f.repo).toMatch(/^[A-Za-z0-9][\w-]*\/[\w.-]+$/);
      expect(["releases", "commits"]).toContain(f.canal);
      expect(ids.filter((id) => id === f.id)).toHaveLength(1);
      expect(RECOMMENDED_PACKAGE_IDS).toContain(f.id);
    }
    expect(FICHAS_REPOS_APROBADAS).toHaveLength(APROBADAS_FICHAS.length);
  });
});
