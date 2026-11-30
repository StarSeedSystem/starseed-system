import { describe, it, expect } from "vitest";
import {
  combinarLecturasLaunchctl,
  interpretarPlistLaunchctl,
  interpretarTablaLaunchctl,
  ETIQUETA_TUNEL_META_GENESIS,
} from "../tunel-launchctl";

describe("interpretarPlistLaunchctl", () => {
  it("lee el PID del plist que devuelve `launchctl list <etiqueta>`", () => {
    const salida = [
      "{",
      '\t"Label" = "com.starseed.tunel-metagenesis";',
      '\t"LastExitStatus" = 0;',
      '\t"PID" = 26590;',
      "};",
    ].join("\n");
    expect(interpretarPlistLaunchctl(salida, ETIQUETA_TUNEL_META_GENESIS)).toEqual({
      cargado: true,
      pid: 26590,
    });
  });

  it("dice cargado sin PID cuando el servicio esta cargado pero parado", () => {
    const salida = '{ "Label" = "com.starseed.tunel-metagenesis"; "LastExitStatus" = 0; };';
    expect(interpretarPlistLaunchctl(salida, ETIQUETA_TUNEL_META_GENESIS)).toEqual({
      cargado: true,
      pid: null,
    });
  });

  it("dice no cargado si la etiqueta no aparece", () => {
    expect(interpretarPlistLaunchctl("Could not find service", ETIQUETA_TUNEL_META_GENESIS)).toEqual({
      cargado: false,
      pid: null,
    });
  });
});

describe("interpretarTablaLaunchctl", () => {
  it("lee la fila PID-Status-Label de `launchctl list`", () => {
    const salida = [
      "PID\tStatus\tLabel",
      "123\t0\tcom.apple.something",
      "26590\t0\tcom.starseed.tunel-metagenesis",
    ].join("\n");
    expect(interpretarTablaLaunchctl(salida, ETIQUETA_TUNEL_META_GENESIS)).toEqual({
      cargado: true,
      pid: 26590,
    });
  });

  it("entiende un '-' como PID: cargado pero parado", () => {
    const salida = "-\t0\tcom.starseed.tunel-metagenesis";
    expect(interpretarTablaLaunchctl(salida, ETIQUETA_TUNEL_META_GENESIS)).toEqual({
      cargado: true,
      pid: null,
    });
  });

  it("dice no cargado si no hay fila", () => {
    expect(interpretarTablaLaunchctl("PID\tStatus\tLabel", ETIQUETA_TUNEL_META_GENESIS)).toEqual({
      cargado: false,
      pid: null,
    });
  });
});

describe("combinarLecturasLaunchctl", () => {
  it("el PID de cualquiera de las dos lecturas manda", () => {
    expect(
      combinarLecturasLaunchctl(
        { cargado: false, pid: null },
        { cargado: true, pid: 26590 }
      )
    ).toEqual({ cargado: true, pid: 26590 });
    expect(
      combinarLecturasLaunchctl(
        { cargado: true, pid: 7 },
        { cargado: false, pid: null }
      )
    ).toEqual({ cargado: true, pid: 7 });
  });

  it("sin nada cargado: no cargado y sin PID", () => {
    expect(
      combinarLecturasLaunchctl(
        { cargado: false, pid: null },
        { cargado: false, pid: null }
      )
    ).toEqual({ cargado: false, pid: null });
  });
});
