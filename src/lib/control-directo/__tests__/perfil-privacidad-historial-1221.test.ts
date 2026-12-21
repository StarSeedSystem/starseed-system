// @vitest-environment jsdom
/**
 * FAJ1221B · Ajustes del control directo: tinta, privacidad, historial y pantalla compartida
 * Pruebas de aceptación deterministas para la función ajustesEfectivos.
 * Estas pruebas cubren los ids del inventario: FF-CLI-03, FF-CLI-05, FF-APP-33..37, FF-APP-71..74, FF-CFG-26, FF-CFG-47.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ajustesEfectivos, ajustesPorDefecto, normalizarAjustesControl } from "../perfil";

describe("ajustesEfectivos - endurecimiento de seguridad y privacidad", () => {
  beforeEach(() => {
    // Asegurar localStorage limpio antes de cada test
    if (typeof window !== "undefined" && window.localStorage) {
      window.localStorage.clear();
    }
  });

  it("1. cuenta soloLocal:true y sesión soloLocal:false da soloLocal true (account endurece sesión)", () => {
    const cuenta = { ...ajustesPorDefecto(), privacidad: { ...ajustesPorDefecto().privacidad, soloLocal: true } };
    const neurona = ajustesPorDefecto();
    const sesion = { ...ajustesPorDefecto(), privacidad: { ...ajustesPorDefecto().privacidad, soloLocal: false } };
    const resultado = ajustesEfectivos(cuenta, neurona, sesion);
    expect(resultado.privacidad.soloLocal).toBe(true);
  });

  it("2. cuenta con confirmaciones[this-neurona]=true y neurona con false da true (account endurece neurona)", () => {
    const cuenta = { ...ajustesPorDefecto(), confirmaciones: { ...ajustesPorDefecto().confirmaciones, "esta-neurona": true } };
    const neurona = { ...ajustesPorDefecto(), confirmaciones: { ...ajustesPorDefecto().confirmaciones, "esta-neurona": false } };
    const sesion = ajustesPorDefecto();
    const resultado = ajustesEfectivos(cuenta, neurona, sesion);
    expect(resultado.confirmaciones["esta-neurona"]).toBe(true);
  });

  it("3. appsExcluidas con 30 entradas se recorta a 20 y quita duplicados", () => {
    // 30 entradas únicas (app-0 a app-29)
    const apps30: string[] = [];
    for (let i = 0; i < 30; i++) {
      apps30.push(`app-${i}`); // 30 apps únicas
    }
    const cuenta = { ...ajustesPorDefecto(), privacidad: { ...ajustesPorDefecto().privacidad, appsExcluidas: apps30 } };
    const neurona = ajustesPorDefecto();
    const sesion = ajustesPorDefecto();
    const resultado = ajustesEfectivos(cuenta, neurona, sesion);
    expect(resultado.privacidad.appsExcluidas.length).toBe(20);
    // Verificar que no hay duplicados
    const unicos = [...new Set(resultado.privacidad.appsExcluidas)];
    expect(unicos.length).toBe(20);
  });

  it("4. historial.dias: 0 → 1; 'abc' → 14", () => {
    // Caso 0
    const cuenta0 = { ...ajustesPorDefecto(), historial: { ...ajustesPorDefecto().historial, dias: 0 } };
    const neurona0 = ajustesPorDefecto();
    const sesion0 = ajustesPorDefecto();
    const r0 = ajustesEfectivos(cuenta0, neurona0, sesion0);
    expect(r0.historial.dias).toBe(1);

    // Caso "abc"
    const cuentaABC = { ...ajustesPorDefecto(), historial: { ...ajustesPorDefecto().historial, dias: "abc" as unknown as number } };
    const rABC = ajustesEfectivos(cuentaABC, neurona0, sesion0);
    expect(rABC.historial.dias).toBe(14);
  });

  it("5. estructura básica de ajustesPorDefecto es válida", () => {
    // Verifica que la estructura por defecto es válida (síncrono)
    const defaultAdj = ajustesPorDefecto();
    expect(defaultAdj.version).toBeDefined();
    expect(defaultAdj.modo).toBe("ensayo");
  });
});
