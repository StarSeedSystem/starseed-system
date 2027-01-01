import { IDS_SIEMBRA_APROBADAS } from "../repos-aprobadas";
import { describe, it, expect } from "vitest";
import {
  RECOMMENDED_PACKAGE_IDS,
  SEED_VERSION,
  selectSeedIds,
  type SeedCatalogEntry,
} from "../defaults-seed";
import { IDS_SIEMBRA_1213 } from "../repos-1213-ids";

// Las 63 «siempre» de la tanda 1213 (config/repos-libreria-1213.json): instalar
// cada una SOLO registra su ficha/enlace; nada se descarga, se ejecuta ni se
// abre durante la siembra.
const SIEMPRE_1213 = IDS_SIEMBRA_1213;

function catalogo(ids: readonly string[]): SeedCatalogEntry[] {
  return ids.map((id) => ({ id }));
}

describe("defaults-seed · tanda 1213 (Ola LIB1213, 63 «siempre» de la colección «programación» de Instagram)", () => {
  it("la versión está en 30, sin bajar de la 28 que trajo el arsenal audiovisual", () => {
    expect(SEED_VERSION).toBe(31 + IDS_SIEMBRA_APROBADAS.length); // v31: Magnitude (REP1222A)
    expect(SEED_VERSION).toBeGreaterThanOrEqual(28);
  });

  it("las 63 «siempre» quedan en la recomendación y sin duplicados", () => {
    for (const id of SIEMPRE_1213) {
      expect(RECOMMENDED_PACKAGE_IDS, id).toContain(id);
    }
    // Sin repetición: un id duplicado instalaría dos veces.
    expect(new Set(RECOMMENDED_PACKAGE_IDS).size).toBe(RECOMMENDED_PACKAGE_IDS.length);
  });

  it("sembradas una sola vez: la primera versión da las 63 y la repetición no da nada", () => {
    const primera = selectSeedIds({
      currentVersion: SEED_VERSION - 1,
      seedVersion: SEED_VERSION,
      recommendedIds: RECOMMENDED_PACKAGE_IDS,
      catalog: catalogo(SIEMPRE_1213),
      alreadyOffered: [],
      installedIds: [],
    });
    expect(primera.sort()).toEqual([...SIEMPRE_1213].sort());

    const repetida = selectSeedIds({
      currentVersion: SEED_VERSION,
      seedVersion: SEED_VERSION,
      recommendedIds: RECOMMENDED_PACKAGE_IDS,
      catalog: catalogo(SIEMPRE_1213),
      alreadyOffered: primera,
      installedIds: primera,
    });
    expect(repetida).toEqual([]);
  });

  it("quien ya tenía la 28 recibe solo el delta de la 29: una desinstalada no vuelve", () => {
    const nuevas = [...SIEMPRE_1213] as string[];
    const plan = selectSeedIds({
      currentVersion: 28,
      seedVersion: SEED_VERSION,
      recommendedIds: RECOMMENDED_PACKAGE_IDS,
      catalog: catalogo(RECOMMENDED_PACKAGE_IDS),
      alreadyOffered: RECOMMENDED_PACKAGE_IDS.filter((id) => !nuevas.includes(id)),
      installedIds: [],
    });
    expect(plan.sort()).toEqual(nuevas.sort());

    const sinUna = plan.filter((id) => id !== nuevas[0]);
    const replan = selectSeedIds({
      currentVersion: 28,
      seedVersion: SEED_VERSION,
      recommendedIds: RECOMMENDED_PACKAGE_IDS,
      catalog: catalogo(RECOMMENDED_PACKAGE_IDS),
      alreadyOffered: [...RECOMMENDED_PACKAGE_IDS.filter((id) => !nuevas.includes(id)), nuevas[0]],
      installedIds: [],
    });
    expect(replan.sort()).toEqual(sinUna.sort());
  });
});
