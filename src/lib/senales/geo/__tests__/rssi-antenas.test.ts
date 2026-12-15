import { describe, expect, it } from "vitest";
import type { AntenaMarca } from "../marcas";
import { aplicarRssi, calidadDeRssi, rssiMasReciente, type LecturaRssi } from "../rssi-antenas";

describe("calidadDeRssi", () => {
  it("convierte -40 dBm a 1 (excelente)", () => {
    expect(calidadDeRssi(-40)).toBe(1);
  });

  it("convierte -110 dBm a 0 (límite)", () => {
    expect(calidadDeRssi(-110)).toBe(0);
  });

  it("convierte -75 dBm a 0.5 (margen medio)", () => {
    expect(calidadDeRssi(-75)).toBeCloseTo(0.5, 2);
  });

  it("recorta valores por encima de 1", () => {
    expect(calidadDeRssi(-30)).toBe(1);
  });

  it("recorta valores por debajo de 0", () => {
    expect(calidadDeRssi(-120)).toBe(0);
  });

  it("devuelve null para valores no finitos", () => {
    expect(calidadDeRssi(Infinity)).toBeNull();
    expect(calidadDeRssi(-Infinity)).toBeNull();
    expect(calidadDeRssi(NaN)).toBeNull();
  });

  it("redondea a 2 decimales", () => {
    expect(calidadDeRssi(-63.456)).toBeCloseTo(0.66, 2);
  });
});

describe("rssiMasReciente", () => {
  const ahora = 1_000_000;

  it("devuelve null si no hay lecturas", () => {
    expect(rssiMasReciente([], "ble", ahora)).toBeNull();
    expect(rssiMasReciente([], "wifi", ahora)).toBeNull();
  });

  it("devuelve la más reciente dentro de la vigencia", () => {
    const lecturas: LecturaRssi[] = [
      { kind: "ble", dbm: -80, t: ahora - 10_000 },
      { kind: "ble", dbm: -70, t: ahora - 5_000 },
      { kind: "ble", dbm: -90, t: ahora - 120_000 },
    ];
    const resultado = rssiMasReciente(lecturas, "ble", ahora);
    expect(resultado).toEqual({ kind: "ble", dbm: -70, t: ahora - 5_000 });
  });

  it("ignora lecturas fuera de la vigencia (60s por defecto)", () => {
    const lecturas: LecturaRssi[] = [
      { kind: "ble", dbm: -80, t: ahora - 70_000 },
    ];
    expect(rssiMasReciente(lecturas, "ble", ahora)).toBeNull();
  });

  it("filtra por kind", () => {
    const lecturas: LecturaRssi[] = [
      { kind: "ble", dbm: -80, t: ahora - 10_000 },
      { kind: "wifi", dbm: -70, t: ahora - 5_000 },
    ];
    expect(rssiMasReciente(lecturas, "ble", ahora)).toEqual({ kind: "ble", dbm: -80, t: ahora - 10_000 });
    expect(rssiMasReciente(lecturas, "wifi", ahora)).toEqual({ kind: "wifi", dbm: -70, t: ahora - 5_000 });
  });

  it("usa vigencia personalizada", () => {
    const lecturas: LecturaRssi[] = [
      { kind: "wifi", dbm: -70, t: ahora - 30_000 },
    ];
    expect(rssiMasReciente(lecturas, "wifi", ahora, 60_000)).toEqual({ kind: "wifi", dbm: -70, t: ahora - 30_000 });
    expect(rssiMasReciente(lecturas, "wifi", ahora, 20_000)).toBeNull();
  });
});

describe("aplicarRssi", () => {
  const ahora = 1_000_000;

  it("no modifica antenas con calidad ya medida", () => {
    const antenas: AntenaMarca[] = [
      {
        kind: "ble",
        etiqueta: "Bluetooth",
        valor: "test",
        medida: true,
        calidad: 0.8,
        t: ahora - 5_000,
        fuente: "test",
      },
    ];
    const result = aplicarRssi(antenas, [], ahora);
    expect(result[0].calidad).toBe(0.8);
    expect(result[0].t).toBe(ahora - 5_000);
  });

  it("aplica calidad a antenas ble con calidad null y lectura vigente", () => {
    const lecturas: LecturaRssi[] = [
      { kind: "ble", dbm: -65, t: ahora - 5_000 },
    ];
    const antenas: AntenaMarca[] = [
      {
        kind: "ble",
        etiqueta: "Bluetooth",
        valor: "original",
        medida: false,
        calidad: null,
        t: null,
        fuente: "",
      },
    ];
    const result = aplicarRssi(antenas, lecturas, ahora);
    expect(result[0].calidad).toBe(((-65 + 110) / 70).toFixed(2) * 1);
    expect(result[0].medida).toBe(true);
    expect(result[0].t).toBe(ahora - 5_000);
    expect(result[0].fuente).toBe("RSSI leído por la radio de este aparato");
    expect(result[0].valor).toBe("original · señal -65 dBm");
    expect(result[0].nota).toBeUndefined();
  });

  it("no aplica calidad a lecturas fuera de vigencia", () => {
    const lecturas: LecturaRssi[] = [
      { kind: "ble", dbm: -65, t: ahora - 120_000 },
    ];
    const antenas: AntenaMarca[] = [
      {
        kind: "ble",
        etiqueta: "Bluetooth",
        valor: "original",
        medida: false,
        calidad: null,
        t: null,
        fuente: "",
      },
    ];
    const result = aplicarRssi(antenas, lecturas, ahora);
    expect(result[0].calidad).toBeNull();
    expect(result[0].t).toBeNull();
  });

  it("aplica calidad a antenas wifi con calidad null y lectura vigente", () => {
    const lecturas: LecturaRssi[] = [
      { kind: "wifi", dbm: -55, t: ahora - 10_000 },
    ];
    const antenas: AntenaMarca[] = [
      {
        kind: "wifi",
        etiqueta: "Wi-Fi",
        valor: "original",
        medida: false,
        calidad: null,
        t: null,
        fuente: "",
      },
    ];
    const result = aplicarRssi(antenas, lecturas, ahora);
    expect(result[0].calidad).toBe(((-55 + 110) / 70).toFixed(2) * 1);
    expect(result[0].medida).toBe(true);
  });

  it("ignora otras antenas (ip, account, lora, serial)", () => {
    const lecturas: LecturaRssi[] = [
      { kind: "ble", dbm: -65, t: ahora - 5_000 },
    ];
    const antenas: AntenaMarca[] = [
      { kind: "ip", etiqueta: "Internet", valor: "test", medida: true, calidad: 0.9, t: ahora, fuente: "test" },
      { kind: "lora", etiqueta: "LoRa", valor: "test", medida: true, calidad: null, t: null, fuente: "test" },
      { kind: "serial", etiqueta: "Serie", valor: "test", medida: true, calidad: null, t: null, fuente: "test" },
    ];
    const result = aplicarRssi(antenas, lecturas, ahora);
    expect(result[0].calidad).toBe(0.9);
    expect(result[1].calidad).toBeNull();
    expect(result[2].calidad).toBeNull();
  });

  it("no muta la entrada", () => {
    const antenas: AntenaMarca[] = [
      {
        kind: "ble",
        etiqueta: "Bluetooth",
        valor: "original",
        medida: false,
        calidad: null,
        t: null,
        fuente: "",
      },
    ];
    const lecturas: LecturaRssi[] = [
      { kind: "ble", dbm: -65, t: ahora - 5_000 },
    ];
    const clone = JSON.parse(JSON.stringify(antenas));
    aplicarRssi(antenas, lecturas, ahora);
    expect(antenas).toEqual(clone);
  });

  it("corta valor a [0,1]", () => {
    const lecturas: LecturaRssi[] = [
      { kind: "ble", dbm: -30, t: ahora - 5_000 },
    ];
    const antenas: AntenaMarca[] = [
      {
        kind: "ble",
        etiqueta: "Bluetooth",
        valor: "original",
        medida: false,
        calidad: null,
        t: null,
        fuente: "",
      },
    ];
    const result = aplicarRssi(antenas, lecturas, ahora);
    expect(result[0].calidad).toBe(1);
  });
});