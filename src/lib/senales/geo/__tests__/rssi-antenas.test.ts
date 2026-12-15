import { describe, expect, it } from "vitest";
import { aplicarRssi, calidadDeRssi, rssiMasReciente, type LecturaRssi } from "../rssi-antenas";
import type { AntenaMarca } from "../marcas";

const AHORA = 1_700_000_000_000;

describe("calidadDeRssi", () => {
  it("retorna null para valores no finitos", () => {
    expect(calidadDeRssi(NaN)).toBe(null);
    expect(calidadDeRssi(Infinity)).toBe(null);
    expect(calidadDeRssi(-Infinity)).toBe(null);
  });

  it("recorta a 0: valores <= -110 dBm", () => {
    expect(calidadDeRssi(-110)).toBe(0);
    expect(calidadDeRssi(-120)).toBe(0);
  });

  it("recorta a 1: valores >= -40 dBm", () => {
    expect(calidadDeRssi(-40)).toBe(1);
    expect(calidadDeRssi(-30)).toBe(1);
  });

  it("interpolación correcta: -75 dBm = 0.5", () => {
    expect(calidadDeRssi(-75)).toBe(0.5);
  });

  it("interpolación lineal en el rango", () => {
    expect(calidadDeRssi(-100)).toBe(0.14);
    expect(calidadDeRssi(-90)).toBe(0.29);
    expect(calidadDeRssi(-75)).toBe(0.5);
    expect(calidadDeRssi(-50)).toBe(0.86);
    expect(calidadDeRssi(-45)).toBe(0.93);
  });

  it("redondea a 2 decimales", () => {
    expect(calidadDeRssi(-95)).toBe(0.21);
    expect(calidadDeRssi(-83)).toBe(0.39);
  });
});

describe("rssiMasReciente", () => {
  const crearLectura = (kind: "ble" | "wifi", dbm: number, t: number): LecturaRssi => ({ kind, dbm, t });

  it("retorna null si no hay lecturas", () => {
    expect(rssiMasReciente([], "ble", AHORA)).toBe(null);
  });

  it("retorna null si ninguna lectura está dentro de la vigencia", () => {
    const lecturas: LecturaRssi[] = [
      crearLectura("ble", -60, AHORA - 120_000),
      crearLectura("wifi", -70, AHORA - 90_000),
    ];
    expect(rssiMasReciente(lecturas, "ble", AHORA)).toBe(null);
  });

  it("retorna la más reciente dentro de la vigencia", () => {
    const lecturas: LecturaRssi[] = [
      crearLectura("ble", -80, AHORA - 45_000),
      crearLectura("ble", -70, AHORA - 30_000),
      crearLectura("wifi", -60, AHORA - 5_000),
    ];
    const resultado = rssiMasReciente(lecturas, "ble", AHORA);
    expect(resultado).toEqual(crearLectura("ble", -70, AHORA - 30_000));
  });

  it("filtra por kind", () => {
    const lecturas: LecturaRssi[] = [
      crearLectura("ble", -80, AHORA - 10_000),
      crearLectura("wifi", -60, AHORA - 5_000),
    ];
    expect(rssiMasReciente(lecturas, "ble", AHORA)).toEqual(crearLectura("ble", -80, AHORA - 10_000));
    expect(rssiMasReciente(lecturas, "wifi", AHORA)).toEqual(crearLectura("wifi", -60, AHORA - 5_000));
  });

  it("usa vigenciaMs por defecto de 60_000", () => {
    const lecturas: LecturaRssi[] = [
      crearLectura("ble", -60, AHORA - 59_000),
    ];
    expect(rssiMasReciente(lecturas, "ble", AHORA)).toEqual(crearLectura("ble", -60, AHORA - 59_000));
  });

  it("ignora lecturas de hace más de 60 segundos si se especifica vigenciaMs", () => {
    const lecturas: LecturaRssi[] = [
      crearLectura("ble", -60, AHORA - 61_000),
    ];
    expect(rssiMasReciente(lecturas, "ble", AHORA, 60_000)).toBe(null);
  });
});

describe("aplicarRssi", () => {
  const crearAntena = (kind: "ble" | "wifi", calidad: number | null, valor = "Antena Test"): AntenaMarca => ({
    kind,
    etiqueta: kind === "ble" ? "Bluetooth" : "Wi-Fi",
    valor,
    medida: true,
    calidad,
    t: null,
    fuente: "test",
  });

  it("no modifica las que ya tienen calidad medida", () => {
    const antenas: readonly AntenaMarca[] = [
      { ...crearAntena("ble", 0.8), valor: "Antena existente" },
    ];
    const lecturas: LecturaRssi[] = [{ kind: "ble", dbm: -50, t: AHORA }];
    const resultado = aplicarRssi(antenas, lecturas, AHORA);

    expect(resultado).toHaveLength(1);
    expect(resultado[0].calidad).toBe(0.8);
    expect(resultado[0].valor).toBe("Antena existente");
    expect(resultado[0].t).toBe(null);
  });

  it("aplica calidad a antenas con calidad null y lectura vigente", () => {
    const antenas: readonly AntenaMarca[] = [crearAntena("ble", null)];
    const lecturas: LecturaRssi[] = [{ kind: "ble", dbm: -60, t: AHORA - 10_000 }];
    const resultado = aplicarRssi(antenas, lecturas, AHORA);

    expect(resultado).toHaveLength(1);
    expect(resultado[0].calidad).toBe(0.71);
    expect(resultado[0].medida).toBe(true);
    expect(resultado[0].t).toBe(AHORA - 10_000);
    expect(resultado[0].valor).toBe("Antena Test · señal -60 dBm");
    expect(resultado[0].fuente).toBe("RSSI leído por la radio de este aparato");
    expect(resultado[0].nota).toBeUndefined();
  });

  it("ignora lecturas de hace más de 2 minutos", () => {
    const antenas: readonly AntenaMarca[] = [crearAntena("wifi", null)];
    const lecturas: LecturaRssi[] = [{ kind: "wifi", dbm: -70, t: AHORA - 130_000 }];

    const resultado = aplicarRssi(antenas, lecturas, AHORA);

    expect(resultado[0].calidad).toBe(null);
  });

  it("no toca antenas sin lectura vigente", () => {
    const antenas: readonly AntenaMarca[] = [crearAntena("ble", null)];
    const lecturas: LecturaRssi[] = [{ kind: "ble", dbm: -50, t: AHORA - 120_000 }];

    const resultado = aplicarRssi(antenas, lecturas, AHORA);

    expect(resultado[0].calidad).toBe(null);
  });

  it("maneja múltiples antenas del mismo tipo", () => {
    const antenas: readonly AntenaMarca[] = [
      { ...crearAntena("ble", null), valor: "BT 1" },
      { ...crearAntena("ble", 0.5), valor: "BT 2" },
      { ...crearAntena("wifi", null), valor: "WiFi 1" },
    ];
    const lecturas: LecturaRssi[] = [
      { kind: "ble", dbm: -50, t: AHORA - 10_000 },
      { kind: "wifi", dbm: -80, t: AHORA - 5_000 },
    ];

    const resultado = aplicarRssi(antenas, lecturas, AHORA);

    expect(resultado).toHaveLength(3);
    expect(resultado[0].valor).toBe("BT 1 · señal -50 dBm");
    expect(resultado[0].calidad).toBe(0.86);
    expect(resultado[1].calidad).toBe(0.5);
    expect(resultado[1].valor).toBe("BT 2");
    expect(resultado[2].calidad).toBe(0.43);
    expect(resultado[2].valor).toBe("WiFi 1 · señal -80 dBm");
  });

  it("no muta la entrada", () => {
    const antenas: readonly AntenaMarca[] = [crearAntena("ble", null)];
    const lecturas: LecturaRssi[] = [{ kind: "ble", dbm: -50, t: AHORA }];
    const original = antenas[0].valor;

    aplicarRssi(antenas, lecturas, AHORA);

    expect(antenas[0].valor).toBe(original);
  });

  it("retorna copias nuevas", () => {
    const antenas: readonly AntenaMarca[] = [crearAntena("ble", null)];
    const lecturas: LecturaRssi[] = [{ kind: "ble", dbm: -50, t: AHORA }];

    const resultado = aplicarRssi(antenas, lecturas, AHORA);

    expect(resultado[0]).not.toBe(antenas[0]);
  });

  it("borra la nota si existía", () => {
    const antenas: readonly AntenaMarca[] = [
      { ...crearAntena("ble", null), nota: "nota previa" },
    ];
    const lecturas: LecturaRssi[] = [{ kind: "ble", dbm: -50, t: AHORA }];

    const resultado = aplicarRssi(antenas, lecturas, AHORA);

    expect(resultado[0].nota).toBeUndefined();
  });

  it("no mezcla tipos: wifi no afecta ble", () => {
    const antenas: readonly AntenaMarca[] = [
      { ...crearAntena("ble", null), valor: "BT" },
      { ...crearAntena("wifi", null), valor: "WiFi" },
    ];
    const lecturas: LecturaRssi[] = [{ kind: "wifi", dbm: -60, t: AHORA }];

    const resultado = aplicarRssi(antenas, lecturas, AHORA);

    expect(resultado[0].valor).toBe("BT");
    expect(resultado[0].calidad).toBe(null);
    expect(resultado[1].valor).toBe("WiFi · señal -60 dBm");
    expect(resultado[1].calidad).toBe(0.71);
  });
});