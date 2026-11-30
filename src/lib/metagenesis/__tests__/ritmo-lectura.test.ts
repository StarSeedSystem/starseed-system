import { describe, expect, it } from "vitest";

import { LECTURA_ESPERANDO_MS, LECTURA_REPOSO_MS, REELEGIR_CON_VIDA_MS, REELEGIR_SIN_VIDA_MS, esperaDeLectura, tocaReelegir } from "../ritmo-lectura";

describe("ritmo de lectura de la vista de MetaGenesis (DIR1129G)", () => {
  it("en reposo se lee al ritmo del latido de los nodos (5 min), no cada 90 s", () => {
    expect(esperaDeLectura([])).toBe(LECTURA_REPOSO_MS);
    expect(esperaDeLectura(null)).toBe(LECTURA_REPOSO_MS);
    expect(esperaDeLectura([{ estado: "hecha" }, { estado: "caducada" }, { estado: "rechazada" }])).toBe(LECTURA_REPOSO_MS);
    expect(LECTURA_REPOSO_MS).toBe(300_000);
  });

  it("con una orden en marcha se mira seguido: alguien espera el resultado", () => {
    for (const estado of ["pendiente", "tomada", "en_marcha"]) {
      expect(esperaDeLectura([{ estado: "hecha" }, { estado }])).toBe(LECTURA_ESPERANDO_MS);
    }
  });

  it("la fuente se vuelve a elegir cada media hora si hay nodos vivos, y pronto si no hay ninguno", () => {
    expect(tocaReelegir(REELEGIR_CON_VIDA_MS, 0, true)).toBe(false);
    expect(tocaReelegir(REELEGIR_CON_VIDA_MS + 1, 0, true)).toBe(true);
    expect(tocaReelegir(5 * 60_000 + 1, 0, true)).toBe(false); // antes: cada 5 min
    expect(tocaReelegir(REELEGIR_SIN_VIDA_MS + 1, 0, false)).toBe(true);
    expect(tocaReelegir(REELEGIR_SIN_VIDA_MS, 0, false)).toBe(false);
  });
});
