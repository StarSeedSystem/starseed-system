import { describe, it, expect } from "vitest";
import { validarManifiesto, type PunteroCapa } from "../capas-cuenta";

describe("capas-cuenta", () => {
  it("valida manifiesto correctamente", () => {
    expect(validarManifiesto({ categorias: [] })).toBe(true);
    expect(validarManifiesto({})).toBe(false);
    expect(validarManifiesto(null)).toBe(false);
  });

  it("define estructura de puntero de capa", () => {
    const puntero: PunteroCapa = {
      id: "c1",
      nombre: "Producción StarSeed",
      nodo: "maggabox",
      rutaRelativa: "capas_privadas/maggasukha/produccion-starseed",
      driveId: "1VdO_wGAMjJM4bGoIRIF_WovlZyYMuwqY",
      canal: "Producción audiovisual · diseño",
    };
    expect(puntero.id).toBe("c1");
    expect(puntero.nodo).toBe("maggabox");
  });
});
