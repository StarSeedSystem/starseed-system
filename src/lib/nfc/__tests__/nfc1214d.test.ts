import { describe, it, expect } from "vitest";
import { sugerirPorNeurona } from "../aprendizaje-decisiones";

const hoy = 1700003600000;

describe("sugerirPorNeurona · recordar", () => {
  it("3 aceptadas -> recordar con confianza 1", () => {
    const dec = [
      { neuronaId: "n-1", accion: "aceptada", en: hoy },
      { neuronaId: "n-1", accion: "aceptada", en: hoy },
      { neuronaId: "n-1", accion: "aceptada", en: hoy },
    ];
    const res = sugerirPorNeurona(dec, hoy);
    expect(res).toHaveLength(1);
    expect(res[0]).toEqual({
      neuronaId: "n-1",
      sugerencia: "recordar",
      confianza: 1,
      motivo: "La aceptaste 3 veces seguidas.",
    });
  });

  it("4 ignoradas y 1 aceptada -> ignorar con 0.8", () => {
    const dec = [
      { neuronaId: "n-1", accion: "aceptada", en: hoy },
      { neuronaId: "n-1", accion: "ignorada", en: hoy },
      { neuronaId: "n-1", accion: "ignorada", en: hoy },
      { neuronaId: "n-1", accion: "ignorada", en: hoy },
      { neuronaId: "n-1", accion: "ignorada", en: hoy },
    ];
    const res = sugerirPorNeurona(dec, hoy);
    expect(res).toHaveLength(1);
    expect(res[0]).toEqual({
      neuronaId: "n-1",
      sugerencia: "ignorar",
      confianza: 0.8,
      motivo: "La rechazaste o ignoraste 4 de 5 veces.",
    });
  });

  it("2 decisiones -> nada", () => {
    const dec = [
      { neuronaId: "n-1", accion: "aceptada", en: hoy },
      { neuronaId: "n-1", accion: "aceptada", en: hoy },
    ];
    const res = sugerirPorNeurona(dec, hoy);
    expect(res).toHaveLength(0);
  });

  it("decisiones de hace 40 dias no cuentan", () => {
    const dec = [
      { neuronaId: "n-1", accion: "aceptada", en: hoy - 40 * 24 * 60 * 60 * 1000 },
      { neuronaId: "n-1", accion: "aceptada", en: hoy - 40 * 24 * 60 * 60 * 1000 },
      { neuronaId: "n-1", accion: "aceptada", en: hoy - 40 * 24 * 60 * 60 * 1000 },
    ];
    const res = sugerirPorNeurona(dec, hoy);
    expect(res).toHaveLength(0);
  });

  it("neuronas propias se saltan", () => {
    const propias = new Set(["n-1"]);
    const dec = [
      { neuronaId: "n-1", accion: "aceptada", en: hoy },
      { neuronaId: "n-2", accion: "aceptada", en: hoy },
      { neuronaId: "n-3", accion: "aceptada", en: hoy },
    ];
    const res = sugerirPorNeurona(dec, hoy, undefined, propias);
    expect(res).toHaveLength(0);
  });

  it("salida ordenada por confianza descendente y luego neuronaId", () => {
    const dec1 = [
      { neuronaId: "n-1", accion: "aceptada", en: hoy },
      { neuronaId: "n-1", accion: "aceptada", en: hoy },
      { neuronaId: "n-1", accion: "aceptada", en: hoy },
    ];
    const dec2 = [
      { neuronaId: "n-2", accion: "ignorada", en: hoy },
      { neuronaId: "n-2", accion: "ignorada", en: hoy },
      { neuronaId: "n-2", accion: "ignorada", en: hoy },
      { neuronaId: "n-2", accion: "ignorada", en: hoy },
    ];
    const res = sugerirPorNeurona([...dec1, ...dec2], hoy);
    expect(res).toHaveLength(2);
    expect(res[0].neuronaId).toBe("n-1"); // confianza 1
    expect(res[1].neuronaId).toBe("n-2"); // confianza 0.8
  });
});