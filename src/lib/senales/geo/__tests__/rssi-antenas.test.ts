import { describe, it, expect } from "vitest";
import {
  calidadDeRssi,
  LecturaRssi,
  rssiMasReciente,
  aplicarRssi,
} from "../rssi-antenas";
import type { AntenaMarca } from "../marcas";

describe("calidadDeRssi", () => {
  it("-110 dBm → 0", () => {
    expect(calidadDeRssi(-110)).toBe(0);
  });
  it("-40 dBm → 1", () => {
    expect(calidadDeRssi(-40)).toBe(1);
  });
  it("-75 dBm → 0.5", () => {
    expect(calidadDeRssi(-75)).toBe(0.5);
  });
  it("non-finite → null", () => {
    expect(calidadDeRssi(NaN)).toBeNull();
    expect(calidadDeRssi(Infinity)).toBeNull();
    expect(calidadDeRssi(-Infinity)).toBeNull();
  });
  it("values between -110 and -75 map linearly", () => {
    expect(calidadDeRssi(-100)).toBeCloseTo(0.14);
    expect(calidadDeRssi(-90)).toBeCloseTo(0.29);
  });
  it("values between -75 and -40 map linearly", () => {
    expect(calidadDeRssi(-60)).toBeCloseTo(0.71);
    expect(calidadDeRssi(-50)).toBeCloseTo(0.86);
  });
});

describe("LecturaRssi", () => {
  it("has the correct type shape", () => {
    const lectura: LecturaRssi = { kind: "ble", dbm: -80, t: Date.now() };
    expect(lectura.kind).toBe("ble");
    expect(lectura.dbm).toBe(-80);
    expect(lectura.t).toBeDefined();
  });
});

describe("rssiMasReciente", () => {
  const ahora = Date.now();

  it("returns null when no valid readings", () => {
    const lecturas: LecturaRssi[] = [
      { kind: "ble", dbm: -80, t: ahora - 120_000 },
      { kind: "wifi", dbm: -70, t: ahora - 300_000 },
    ];
    expect(rssiMasReciente(lecturas, "ble", ahora)).toBeNull();
    expect(rssiMasReciente(lecturas, "wifi", ahora)).toBeNull();
  });

  it("returns the newest valid reading", () => {
    const lecturas: LecturaRssi[] = [
      { kind: "ble", dbm: -90, t: ahora - 10_000 },
      { kind: "ble", dbm: -80, t: ahora - 5_000 },
      { kind: "ble", dbm: -85, t: ahora - 30_000 },
    ];
    const resultado = rssiMasReciente(lecturas, "ble", ahora);
    expect(resultado).toEqual({ kind: "ble", dbm: -80, t: ahora - 5_000 });
  });

  it("ignores readings outside vigencia", () => {
    const lecturas: LecturaRssi[] = [
      { kind: "ble", dbm: -80, t: ahora - 10_000 },
      { kind: "ble", dbm: -90, t: ahora - 120_000 },
    ];
    expect(rssiMasReciente(lecturas, "ble", ahora)).toEqual({
      kind: "ble",
      dbm: -80,
      t: ahora - 10_000,
    });
  });

  it("only matches the given kind", () => {
    const lecturas: LecturaRssi[] = [
      { kind: "ble", dbm: -80, t: ahora - 1_000 },
      { kind: "wifi", dbm: -70, t: ahora - 1_000 },
    ];
    expect(rssiMasReciente(lecturas, "ble", ahora)).toEqual({
      kind: "ble",
      dbm: -80,
      t: ahora - 1_000,
    });
    expect(rssiMasReciente(lecturas, "wifi", ahora)).toEqual({
      kind: "wifi",
      dbm: -70,
      t: ahora - 1_000,
    });
  });
});

describe("aplicarRssi", () => {
  const ahora = Date.now();

  it("does NOT touch antennas with existing calidad", () => {
    const antenas = [
      {
        kind: "ble",
        etiqueta: "Bluetooth",
        valor: "desconocido",
        medida: false,
        calidad: 0.8,
        t: null,
        fuente: "otra fuente",
      } as AntenaMarca,
    ];
    const lecturas: LecturaRssi[] = [
      { kind: "ble", dbm: -80, t: ahora - 1_000 },
    ];
    const resultado = aplicarRssi(antenas, lecturas, ahora);
    expect(resultado[0].calidad).toBe(0.8);
    expect(resultado[0].fuente).toBe("otra fuente");
  });

  it("does NOT touch antennas with non-ble/wifi kind", () => {
    const antenas = [
      {
        kind: "lora",
        etiqueta: "LoRa",
        valor: "desconocido",
        medida: false,
        calidad: null,
        t: null,
        fuente: "otra fuente",
      } as AntenaMarca,
    ];
    const lecturas: LecturaRssi[] = [
      { kind: "ble", dbm: -80, t: ahora - 1_000 },
    ];
    const resultado = aplicarRssi(antenas, lecturas, ahora);
    expect(resultado[0].calidad).toBeNull();
    expect(resultado[0].kind).toBe("lora");
  });

  it("applies RSSI quality for ble with valid reading", () => {
    const antena: AntenaMarca = {
      kind: "ble",
      etiqueta: "Bluetooth",
      valor: "desconocido",
      medida: false,
      calidad: null,
      t: null,
      fuente: "otra fuente",
    };
    const lecturas: LecturaRssi[] = [
      { kind: "ble", dbm: -52, t: ahora - 1_000 },
    ];
    const resultado = aplicarRssi([antena], lecturas, ahora);
    expect(resultado[0].calidad).toBeCloseTo(0.83);
    expect(resultado[0].medida).toBe(true);
    expect(resultado[0].t).toBe(ahora - 1_000);
    expect(resultado[0].fuente).toBe("RSSI leído por la radio de este aparato");
    expect(resultado[0].nota).toBeUndefined();
    expect(resultado[0].valor).toBe("desconocido · señal -52 dBm");
  });

  it("applies RSSI quality for wifi with valid reading", () => {
    const antena: AntenaMarca = {
      kind: "wifi",
      etiqueta: "Wi-Fi",
      valor: "desconocido",
      medida: false,
      calidad: null,
      t: null,
      fuente: "otra fuente",
    };
    const lecturas: LecturaRssi[] = [
      { kind: "wifi", dbm: -60, t: ahora - 2_000 },
    ];
    const resultado = aplicarRssi([antena], lecturas, ahora);
    expect(resultado[0].calidad).toBeCloseTo(0.71);
    expect(resultado[0].medida).toBe(true);
    expect(resultado[0].t).toBe(ahora - 2_000);
    expect(resultado[0].fuente).toBe("RSSI leído por la radio de este aparato");
    expect(resultado[0].nota).toBeUndefined();
    expect(resultado[0].valor).toBe("desconocido · señal -60 dBm");
  });

  it("ignores readings outside vigencia (60s)", () => {
    const antena: AntenaMarca = {
      kind: "ble",
      etiqueta: "Bluetooth",
      valor: "desconocido",
      medida: false,
      calidad: null,
      t: null,
      fuente: "otra fuente",
    };
    const lecturas: LecturaRssi[] = [
      { kind: "ble", dbm: -80, t: ahora - 120_000 },
    ];
    const resultado = aplicarRssi([antena], lecturas, ahora);
    expect(resultado[0].calidad).toBeNull();
    expect(resultado[0]).toEqual(antena);
  });

  it("leaves antenna unchanged when no valid reading found", () => {
    const antena: AntenaMarca = {
      kind: "ble",
      etiqueta: "Bluetooth",
      valor: "desconocido",
      medida: false,
      calidad: null,
      t: null,
      fuente: "otra fuente",
    };
    const lecturas: LecturaRssi[] = [
      { kind: "wifi", dbm: -80, t: ahora - 1_000 },
    ];
    const resultado = aplicarRssi([antena], lecturas, ahora);
    expect(resultado[0]).toEqual(antena);
  });

  it("creates new objects (does not mutate input)", () => {
    const antenaOriginal = {
      kind: "ble",
      etiqueta: "Bluetooth",
      valor: "desconocido",
      medida: false,
      calidad: null,
      t: null,
      fuente: "otra fuente",
      nota: "alguna nota",
    } as AntenaMarca;
    const lecturas: LecturaRssi[] = [
      { kind: "ble", dbm: -80, t: ahora - 1_000 },
    ];
    const resultado = aplicarRssi([antenaOriginal], lecturas, ahora);
    expect(resultado[0]).not.toBe(antenaOriginal);
    expect(antenaOriginal.nota).toBe("alguna nota");
    expect(resultado[0].nota).toBeUndefined();
  });
});