/**
 * REV1220-1/2 · La corrección de EU_868 de SIM1220-D8 solo se aplica una vez, solo al defecto antiguo y nunca a una
 * región elegida a mano. Y Australia y Nueva Zelanda van por ANZ.
 */
import { describe, expect, it } from "vitest";
import { MIGRACION_REGION_LORA, migrarRadios, paisDelAparato, regionesPorPais } from "@/lib/network/radios/persistencia-ui";

/** Un guardado «de antes» (eb15c835): sin marca de migración ni `regionLoraAMano`. */
const legado = (regionLora: string, extra: Record<string, unknown> = {}) => {
  const base = migrarRadios(undefined, { neuronaId: "n1", pais: "ES" }).valor as unknown as Record<string, unknown>;
  const { migracionRegion: _m, regionLoraAMano: _a, ...resto } = base;
  return JSON.parse(JSON.stringify({ ...resto, config: { ...(base.config as object), regionLora }, ...extra }));
};

describe("migrarRadios · EU_868 elegido a mano se respeta (REV1220-1)", () => {
  it("un guardado antiguo de México/EE. UU./Canadá/Japón con EU_868 no se toca: ahí nunca fue el defecto", () => {
    for (const pais of ["MX", "US", "CA", "JP"]) {
      const m = migrarRadios(legado("EU_868"), { neuronaId: "n1", pais });
      expect(m.valor.config.regionLora, pais).toBe("EU_868");
      expect(m.notas.join(" "), pais).not.toMatch(/se cambió/);
    }
  });

  it("EU_868 marcado como elegido a mano no se toca ni en Argentina", () => {
    const m = migrarRadios(legado("EU_868", { regionLoraAMano: true }), { neuronaId: "n1", pais: "AR" });
    expect(m.valor.config.regionLora).toBe("EU_868");
    expect(m.valor.regionLoraAMano).toBe(true);
  });

  it("el defecto antiguo de Argentina (EU_868) se corrige a ANZ una sola vez y queda la marca", () => {
    const m1 = migrarRadios(legado("EU_868"), { neuronaId: "n1", pais: "AR" });
    expect(m1.valor.config.regionLora).toBe("ANZ");
    expect(m1.valor.migracionRegion).toBe(MIGRACION_REGION_LORA);
    expect(m1.cambio).toBe(true);
    // Después la persona vuelve a poner EU_868 (p. ej. porque está de viaje en Europa) sin la marca de «a mano»:
    const despues = JSON.parse(JSON.stringify({ ...m1.valor, config: { ...m1.valor.config, regionLora: "EU_868" } }));
    for (let i = 0; i < 3; i++) {
      const m = migrarRadios(despues, { neuronaId: "n1", pais: "AR" });
      expect(m.valor.config.regionLora).toBe("EU_868");
      expect(m.cambio).toBe(false);
    }
  });

  it("un guardado nuevo ya sale con la marca y sin «a mano»", () => {
    const v = migrarRadios(undefined, { neuronaId: "n1", pais: "AR" }).valor;
    expect(v.migracionRegion).toBe(MIGRACION_REGION_LORA);
    expect(v.regionLoraAMano).toBeFalsy();
  });

  it("un guardado antiguo de Europa recibe la marca sin cambiar su región", () => {
    const m = migrarRadios(legado("EU_868"), { neuronaId: "n1", pais: "ES" });
    expect(m.valor.config.regionLora).toBe("EU_868");
    expect(m.valor.migracionRegion).toBe(MIGRACION_REGION_LORA);
  });
});

describe("Australia y Nueva Zelanda → ANZ (REV1220-2)", () => {
  it("AU y NZ tienen región conocida ANZ", () => {
    expect(regionesPorPais("AU")).toMatchObject({ regionLora: "ANZ", conocida: true });
    expect(regionesPorPais("nz")).toMatchObject({ regionLora: "ANZ", conocida: true });
  });
  it("se detectan por zona horaria y por idioma", () => {
    expect(paisDelAparato("Australia/Sydney")).toBe("AU");
    expect(paisDelAparato("Pacific/Auckland")).toBe("NZ");
    expect(paisDelAparato("Etc/UTC", "en-AU")).toBe("AU");
  });
});
