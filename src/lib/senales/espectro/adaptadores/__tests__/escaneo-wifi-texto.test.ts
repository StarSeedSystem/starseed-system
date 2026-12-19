import { describe, it, expect } from "vitest";
import { parsearNmcli, parsearIw, parsearEscaneoWifi } from "../escaneo-wifi-texto";

describe("parsearNmcli", () => {
  it("parsea tres líneas nmcli tersas con canal, frecuencia y RSSI", () => {
    const texto = `6:2437 MHz:78:130 Mbit/s
11:2462 MHz:65:54 Mbit/s
1:2412 MHz:100:30 Mbit/s`;

    const resultados = parsearNmcli(texto);

    expect(resultados).toHaveLength(3);

    expect(resultados[0]).toEqual({
      canal: 6,
      frecuenciaMhz: 2437,
      rssi: -61,
      anchoMhz: 130,
    });

    expect(resultados[1]).toEqual({
      canal: 11,
      frecuenciaMhz: 2462,
      rssi: -67,
      anchoMhz: 54,
    });

    expect(resultados[2]).toEqual({
      canal: 1,
      frecuenciaMhz: 2412,
      rssi: -50,
      anchoMhz: 30,
    });
  });

  it("ignora líneas vacías y con campos no numéricos", () => {
    const texto = `6:2437 MHz:78:130 Mbit/s

invalid line
11:2462 MHz:65:54 Mbit/s`;

    const resultados = parsearNmcli(texto);

    expect(resultados).toHaveLength(2);
  });

  it("devuelve array vacío con texto basura", () => {
    expect(parsearNmcli("")).toEqual([]);
    expect(parsearNmcli("   ")).toEqual([]);
    expect(parsearNmcli("no es un escaneo")).toEqual([]);
  });

  it("parsea 78% como RSSI -61 (fórmula: round(SIGNAL / 2 - 100))", () => {
    const texto = `6:2437 MHz:78:130 Mbit/s`;

    const resultados = parsearNmcli(texto);

    expect(resultados).toHaveLength(1);
    expect(resultados[0].rssi).toBe(-61);
  });

  it("parsea 100% como RSSI -50", () => {
    const texto = `1:2412 MHz:100:30 Mbit/s`;

    const resultados = parsearNmcli(texto);

    expect(resultados[0].rssi).toBe(-50);
  });

  it("parsea 0% como RSSI -100", () => {
    const texto = `6:2437 MHz:0:130 Mbit/s`;

    const resultados = parsearNmcli(texto);

    expect(resultados[0].rssi).toBe(-100);
  });
});

describe("parsearIw", () => {
  it("parsea bloque BSS con freq, signal y canal primario", () => {
    const texto = `BSS 00:11:22:33:44:55 (on wlp2s0)
        freq: 5180
        signal: -62.00 dBm
        primary channel: 36
        SSID: MyNetwork`;

    const resultados = parsearIw(texto);

    expect(resultados).toHaveLength(1);
    expect(resultados[0]).toEqual({
      canal: 36,
      frecuenciaMhz: 5180,
      rssi: -62,
    });
  });

  it("no guarda BSS ni SSID en el resultado", () => {
    const texto = `BSS aa:bb:cc:dd:ee:ff (on wlan0)
        freq: 2437
        signal: -45.00 dBm
        primary channel: 6
        SSID: TestNetwork`;

    const resultados = parsearIw(texto);

    const json = JSON.stringify(resultados);
    expect(json).not.toContain("BSS");
    expect(json).not.toContain("SSID");
    expect(json).not.toContain("00:11:22:33:44:55");
  });

  it("parsea múltiples bloques BSS", () => {
    const texto = `BSS aa:bb:cc:dd:ee:ff (on wlan0)
        freq: 5180
        signal: -55.00 dBm
        primary channel: 36

BSS 11:22:33:44:55:66 (on wlan0)
        freq: 2412
        signal: -70.00 dBm
        primary channel: 1`;

    const resultados = parsearIw(texto);

    expect(resultados).toHaveLength(2);
    expect(resultados[0]).toEqual({ canal: 36, frecuenciaMhz: 5180, rssi: -55 });
    expect(resultados[1]).toEqual({ canal: 1, frecuenciaMhz: 2412, rssi: -70 });
  });

  it("devuelve array vacío con texto basura", () => {
    expect(parsearIw("")).toEqual([]);
    expect(parsearIw("no es un escaneo iw")).toEqual([]);
  });
});

describe("parsearEscaneoWifi", () => {
  it("detecta formato nmcli y usa parsearNmcli", () => {
    const texto = `6:2437 MHz:78:130 Mbit/s
11:2462 MHz:65:54 Mbit/s`;

    const resultados = parsearEscaneoWifi(texto);

    expect(resultados).toHaveLength(2);
    expect(resultados[0].canal).toBe(6);
  });

  it("detecta formato iw y usa parsearIw", () => {
    const texto = `BSS aa:bb:cc:dd:ee:ff (on wlan0)
        freq: 5180
        signal: -62.00 dBm
        primary channel: 36`;

    const resultados = parsearEscaneoWifi(texto);

    expect(resultados).toHaveLength(1);
    expect(resultados[0].frecuenciaMhz).toBe(5180);
  });

  it("limita a 64 redes", () => {
    const lineas: string[] = [];
    for (let i = 0; i < 100; i++) {
      lineas.push(`${i + 1}:2412 MHz:50:30 Mbit/s`);
    }
    const texto = lineas.join("\n");

    const resultados = parsearEscaneoWifi(texto);

    expect(resultados).toHaveLength(64);
  });

  it("devuelve array vacío con texto vacío", () => {
    expect(parsearEscaneoWifi("")).toEqual([]);
    expect(parsearEscaneoWifi("   ")).toEqual([]);
  });
});