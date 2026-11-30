import { describe, expect, it } from "vitest";

import { SONDA_WEB_OCULTA_SIN_SALIDA_MS, SONDA_WEB_SANA_MS, tocaSondarWeb, type EntradaSondaWeb } from "../sonda-economica";

const base: EntradaSondaWeb = { ahora: 1_000_000, ultimaReal: 1_000_000 - 8_000, habiaInternet: true, fallosSeguidos: 0, oculta: false, forzar: false };

describe("sonda económica de la puerta en la web (DIR1129G)", () => {
  it("la primera vez siempre sondea", () => {
    expect(tocaSondarWeb({ ...base, ultimaReal: null })).toBe(true);
  });

  it("con salida y a la vista NO sondea en cada vuelta de 8 s: espera 5 min", () => {
    expect(tocaSondarWeb(base)).toBe(false);
    expect(tocaSondarWeb({ ...base, ultimaReal: base.ahora - SONDA_WEB_SANA_MS + 1 })).toBe(false);
    expect(tocaSondarWeb({ ...base, ultimaReal: base.ahora - SONDA_WEB_SANA_MS })).toBe(true);
  });

  it("una página oculta que ya tiene salida no gasta peticiones, pase el tiempo que pase", () => {
    expect(tocaSondarWeb({ ...base, oculta: true, ultimaReal: base.ahora - 24 * 3600_000 })).toBe(false);
  });

  it("si el sistema avisa de un cambio de red, sondea ya aunque esté oculta", () => {
    expect(tocaSondarWeb({ ...base, forzar: true })).toBe(true);
    expect(tocaSondarWeb({ ...base, forzar: true, oculta: true })).toBe(true);
  });

  it("un fallo aislado se confirma en la vuelta siguiente (hacen falta dos para dar la salida por perdida)", () => {
    expect(tocaSondarWeb({ ...base, fallosSeguidos: 1 })).toBe(true);
    expect(tocaSondarWeb({ ...base, fallosSeguidos: 1, oculta: true })).toBe(true);
  });

  it("sin salida se sigue mirando en cada vuelta para volver en segundos; oculta, una vez por minuto", () => {
    expect(tocaSondarWeb({ ...base, habiaInternet: false })).toBe(true);
    expect(tocaSondarWeb({ ...base, habiaInternet: false, oculta: true })).toBe(false);
    expect(tocaSondarWeb({ ...base, habiaInternet: false, oculta: true, ultimaReal: base.ahora - SONDA_WEB_OCULTA_SIN_SALIDA_MS })).toBe(true);
  });

  it("un día entero a la vista son como mucho 288 sondas, no 10.800", () => {
    let ultimaReal: number | null = null;
    let sondas = 0;
    for (let t = 0; t < 24 * 3600_000; t += 8_000) {
      if (tocaSondarWeb({ ahora: t, ultimaReal, habiaInternet: true, fallosSeguidos: 0, oculta: false, forzar: false })) {
        sondas += 1;
        ultimaReal = t;
      }
    }
    expect(sondas).toBeLessThanOrEqual(288);
    expect(sondas).toBeGreaterThan(200);
  });
});
