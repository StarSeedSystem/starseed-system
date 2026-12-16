/**
 * Tests del parser de texto de escaneo Wi-Fi (MAP1214B).
 */

import { describe, it, expect } from "vitest";
import { parsearNmcli, parsearIw, parsearEscaneoWifi } from "../escaneo-wifi-texto";
import type { EscaneoWifi } from "../wifi";

describe("parsearNmcli", () => {
  it("parsea tres líneas nmcli de ejemplo con canal, frecuencia y RSSI correcto", () => {
    const texto = [
      "6:2437 MHz:78:130 Mbit/s",
      "1:2412 MHz:50:65 Mbit/s",
      "36:5180 MHz:100:400 Mbit/s",
    ].join("\n");

    const resultado = parsearNmcli(texto);

    expect(resultado.length).toBe(3);

    // Línea 1: canal 6, 2437 MHz, 78% → -61 dBm
    expect(resultado[0]).toEqual({
      canal: 6,
      frecuenciaMhz: 2437,
      anchoMhz: undefined,
      rssi: -61,
    });

    // Línea 2: canal 1, 2412 MHz, 50% → -75 dBm
    expect(resultado[1]).toEqual({
      canal: 1,
      frecuenciaMhz: 2412,
      anchoMhz: undefined,
      rssi: -75,
    });

    // Línea 3: canal 36, 5180 MHz, 100% → -50 dBm
    expect(resultado[2]).toEqual({
      canal: 36,
      frecuenciaMhz: 5180,
      anchoMhz: undefined,
      rssi: -50,
    });
  });

  it("ignora líneas vacías", () => {
    const texto = "\n\n6:2437 MHz:78:130 Mbit/s\n\n";
    const resultado = parsearNmcli(texto);
    expect(resultado.length).toBe(1);
  });

  it("ignora líneas con campos no numéricos", () => {
    const texto = [
      "6:2437 MHz:78:130 Mbit/s",
      "invalid:line:here",
      "abc:def:ghi:jkl",
      "1:2412 MHz:50:65 Mbit/s",
    ].join("\n");

    const resultado = parsearNmcli(texto);
    expect(resultado.length).toBe(2);
  });

  it("maneja dos puntos escapados en campos (aunque no debería haber en estos campos)", () => {
    // nmcli -t escapa dos puntos con \:
    const texto = "6:2437 MHz:78:130 Mbit/s";
    const resultado = parsearNmcli(texto);
    expect(resultado.length).toBe(1);
  });

  it("texto basura devuelve array vacío", () => {
    const resultado = parsearNmcli("esto no es nmcli\nni esto");
    expect(resultado).toEqual([]);
  });

  it("fórmula RSSI: 0% → -100, 100% → -50", () => {
    const texto = [
      "1:2412 MHz:0:1 Mbit/s",
      "6:2437 MHz:100:1 Mbit/s",
    ].join("\n");

    const resultado = parsearNmcli(texto);
    expect(resultado[0].rssi).toBe(-100);
    expect(resultado[1].rssi).toBe(-50);
  });
});

describe("parsearIw", () => {
  it("parsea bloque iw con freq, signal y primary channel", () => {
    const texto = `
BSS aa:bb:cc:dd:ee:ff(on wlan0)
	TSF: 1234567890 usec
	freq: 5180
	beacon interval: 100
	capability: ESS Privacy (0x0011)
	signal: -62.00 dBm
	last seen: 10 ms ago
	Information elements from Probe Response frame:
	SSID: MiRedWiFi
	* primary channel: 36
	HT operation:
		* primary channel: 36
`.trim();

    const resultado = parsearIw(texto);

    expect(resultado.length).toBe(1);
    expect(resultado[0]).toEqual({
      canal: 36,
      frecuenciaMhz: 5180,
      anchoMhz: undefined,
      rssi: -62,
    });
  });

  it("NO guarda BSS (MAC) ni SSID en ningún objeto", () => {
    const texto = `
BSS aa:bb:cc:dd:ee:ff(on wlan0)
	freq: 2437
	signal: -55.00 dBm
	SSID: MiRedSecreta
	* primary channel: 6
`.trim();

    const resultado = parsearIw(texto);
    const json = JSON.stringify(resultado);

    expect(json).not.toContain("aa:bb:cc:dd:ee:ff");
    expect(json).not.toContain("MiRedSecreta");
    expect(json).not.toContain("BSS");
    expect(json).not.toContain("SSID");
  });

  it("parsea múltiples bloques BSS", () => {
    const texto = `
BSS 11:22:33:44:55:66(on wlan0)
	freq: 2412
	signal: -40.00 dBm
	* primary channel: 1

BSS aa:bb:cc:dd:ee:ff(on wlan0)
	freq: 5180
	signal: -62.00 dBm
	* primary channel: 36

BSS 77:88:99:aa:bb:cc(on wlan0)
	freq: 5745
	signal: -50.00 dBm
	* primary channel: 149
`.trim();

    const resultado = parsearIw(texto);
    expect(resultado.length).toBe(3);
    expect(resultado[0].canal).toBe(1);
    expect(resultado[0].frecuenciaMhz).toBe(2412);
    expect(resultado[0].rssi).toBe(-40);
    expect(resultado[1].canal).toBe(36);
    expect(resultado[1].frecuenciaMhz).toBe(5180);
    expect(resultado[1].rssi).toBe(-62);
    expect(resultado[2].canal).toBe(149);
    expect(resultado[2].frecuenciaMhz).toBe(5745);
    expect(resultado[2].rssi).toBe(-50);
  });

  it("si falta primary channel, canal queda undefined", () => {
    const texto = `
BSS aa:bb:cc:dd:ee:ff(on wlan0)
	freq: 5180
	signal: -62.00 dBm
	SSID: SinCanal
`.trim();

    const resultado = parsearIw(texto);
    expect(resultado.length).toBe(1);
    expect(resultado[0].canal).toBeUndefined();
    expect(resultado[0].frecuenciaMhz).toBe(5180);
    expect(resultado[0].rssi).toBe(-62);
  });

  it("ignora bloques sin freq o signal válidos", () => {
    const texto = `
BSS aa:bb:cc:dd:ee:ff(on wlan0)
	SSID: SoloNombre

BSS 11:22:33:44:55:66(on wlan0)
	freq: 2437
	signal: -55.00 dBm
	* primary channel: 6
`.trim();

    const resultado = parsearIw(texto);
    expect(resultado.length).toBe(1);
    expect(resultado[0].canal).toBe(6);
  });

  it("texto basura devuelve array vacío", () => {
    const resultado = parsearIw("esto no es iw\nni esto");
    expect(resultado).toEqual([]);
  });
});

describe("parsearEscaneoWifi", () => {
  it("detecta formato nmcli (líneas con dos puntos y MHz)", () => {
    const texto = "6:2437 MHz:78:130 Mbit/s\n1:2412 MHz:50:65 Mbit/s";
    const resultado = parsearEscaneoWifi(texto);
    expect(resultado.length).toBe(2);
    expect(resultado[0].canal).toBe(6);
  });

  it("detecta formato iw (líneas que empiezan por 'BSS ')", () => {
    const texto = `
BSS aa:bb:cc:dd:ee:ff(on wlan0)
	freq: 5180
	signal: -62.00 dBm
	* primary channel: 36
`.trim();
    const resultado = parsearEscaneoWifi(texto);
    expect(resultado.length).toBe(1);
    expect(resultado[0].canal).toBe(36);
  });

  it("limita a 64 redes", () => {
    // Generar 70 líneas nmcli
    const lineas = Array.from({ length: 70 }, (_, i) => `${(i % 14) + 1}:${2412 + i * 5} MHz:50:65 Mbit/s`);
    const texto = lineas.join("\n");

    const resultado = parsearEscaneoWifi(texto);
    expect(resultado.length).toBe(64);
  });

  it("texto basura devuelve array vacío", () => {
    const resultado = parsearEscaneoWifi("basura total");
    expect(resultado).toEqual([]);
  });

  it("prioriza iw si detecta 'BSS ' aunque haya dos puntos", () => {
    const texto = `
BSS aa:bb:cc:dd:ee:ff(on wlan0)
	freq: 5180
	signal: -62.00 dBm
	* primary channel: 36
6:2437 MHz:78:130 Mbit/s
`.trim();
    // Debe detectar iw porque hay línea que empieza por "BSS "
    const resultado = parsearEscaneoWifi(texto);
    expect(resultado.length).toBe(1);
    expect(resultado[0].canal).toBe(36);
  });
});