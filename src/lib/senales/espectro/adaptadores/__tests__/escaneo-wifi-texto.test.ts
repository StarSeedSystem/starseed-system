/**
 * Tests del parser de texto de escaneo Wi-Fi (MAP1214B).
 */

import { describe, it, expect } from "vitest";
import { parsearNmcli, parsearIw, parsearEscaneoWifi, type EscaneoWifi } from "../escaneo-wifi-texto";

describe("parsearNmcli", () => {
  it("parsea líneas nmcli válidas con canal, frecuencia, señal y rate", () => {
    const texto = "6:2437 MHz:78:130 Mbit/s";
    const resultado = parsearNmcli(texto);

    expect(resultado.length).toBe(1);
    expect(resultado[0]).toEqual({
      canal: 6,
      frecuenciaMhz: 2437,
      anchoMhz: 130,
      rssi: -61, // 78% → round(78/2 - 100) = round(39 - 100) = -61
    });
  });

  it("parsea múltiples líneas nmcli", () => {
    const texto = [
      "1:2412 MHz:90:72 Mbit/s",
      "6:2437 MHz:78:130 Mbit/s",
      "11:2462 MHz:45:54 Mbit/s",
    ].join("\n");

    const resultado = parsearNmcli(texto);

    expect(resultado.length).toBe(3);
    expect(resultado[0]).toEqual({ canal: 1, frecuenciaMhz: 2412, anchoMhz: 72, rssi: -55 }); // 90% → -55
    expect(resultado[1]).toEqual({ canal: 6, frecuenciaMhz: 2437, anchoMhz: 130, rssi: -61 }); // 78% → -61
    expect(resultado[2]).toEqual({ canal: 11, frecuenciaMhz: 2462, anchoMhz: 54, rssi: -77 }); // 45% → -77 (Math.round(-77.5) = -77)
  });

  it("ignora líneas vacías", () => {
    const texto = "\n\n6:2437 MHz:78:130 Mbit/s\n\n";
    const resultado = parsearNmcli(texto);
    expect(resultado.length).toBe(1);
  });

  it("ignora líneas con campos no numéricos", () => {
    const texto = "invalid:line:here\n6:2437 MHz:78:130 Mbit/s";
    const resultado = parsearNmcli(texto);
    expect(resultado.length).toBe(1);
    expect(resultado[0].canal).toBe(6);
  });

  it("maneja dos puntos escapados en campos", () => {
    const texto = "6:2437 MHz:78:130\\:00 Mbit/s";
    const resultado = parsearNmcli(texto);
    expect(resultado.length).toBe(1);
    expect(resultado[0].anchoMhz).toBe(130);
  });

  it("texto vacío devuelve array vacío", () => {
    expect(parsearNmcli("")).toEqual([]);
    expect(parsearNmcli("   \n\t  ")).toEqual([]);
  });

  it("nunca lanza excepción", () => {
    expect(() => parsearNmcli("basura total")).not.toThrow();
    expect(() => parsearNmcli("6:no-numero:78:130")).not.toThrow();
  });
});

describe("parsearIw", () => {
  it("parsea bloque iw con freq, signal y primary channel", () => {
    const texto = `
BSS aa:bb:cc:dd:ee:ff(on wlan0)
freq: 5180
signal: -62.00 dBm
* primary channel: 36
SSID: MiRed
`;

    const resultado = parsearIw(texto);

    expect(resultado.length).toBe(1);
    expect(resultado[0]).toEqual({
      canal: 36,
      frecuenciaMhz: 5180,
      rssi: -62,
    });
    // Verificar que NO hay SSID ni BSSID
    const json = JSON.stringify(resultado);
    expect(json).not.toContain("SSID");
    expect(json).not.toContain("aa:bb:cc:dd:ee:ff");
    expect(json).not.toContain("MiRed");
  });

  it("parsea múltiples bloques iw", () => {
    const texto = `
BSS 11:22:33:44:55:66(on wlan0)
freq: 2412
signal: -45.00 dBm
* primary channel: 1
SSID: Red1

BSS aa:bb:cc:dd:ee:ff(on wlan0)
freq: 5180
signal: -62.00 dBm
* primary channel: 36
SSID: Red2
`;

    const resultado = parsearIw(texto);

    expect(resultado.length).toBe(2);
    expect(resultado[0]).toEqual({ canal: 1, frecuenciaMhz: 2412, rssi: -45 });
    expect(resultado[1]).toEqual({ canal: 36, frecuenciaMhz: 5180, rssi: -62 });
  });

  it("funciona sin primary channel (solo freq y signal)", () => {
    const texto = `
BSS aa:bb:cc:dd:ee:ff(on wlan0)
freq: 2437
signal: -55.00 dBm
SSID: SinCanal
`;

    const resultado = parsearIw(texto);

    expect(resultado.length).toBe(1);
    expect(resultado[0]).toEqual({
      frecuenciaMhz: 2437,
      rssi: -55,
    });
    expect(resultado[0].canal).toBeUndefined();
  });

  it("ignora bloques sin freq ni signal", () => {
    const texto = `
BSS aa:bb:cc:dd:ee:ff(on wlan0)
SSID: SoloNombre
`;

    const resultado = parsearIw(texto);
    expect(resultado.length).toBe(0);
  });

  it("texto vacío devuelve array vacío", () => {
    expect(parsearIw("")).toEqual([]);
  });

  it("nunca lanza excepción", () => {
    expect(() => parsearIw("basura")).not.toThrow();
  });
});

describe("parsearEscaneoWifi", () => {
  it("detecta formato iw si hay líneas que empiezan por 'BSS '", () => {
    const texto = `
BSS aa:bb:cc:dd:ee:ff(on wlan0)
freq: 5180
signal: -62.00 dBm
* primary channel: 36
`;

    const resultado = parsearEscaneoWifi(texto);
    expect(resultado.length).toBe(1);
    expect(resultado[0].canal).toBe(36);
  });

  it("usa nmcli si no hay líneas 'BSS '", () => {
    const texto = "6:2437 MHz:78:130 Mbit/s";
    const resultado = parsearEscaneoWifi(texto);
    expect(resultado.length).toBe(1);
    expect(resultado[0].canal).toBe(6);
  });

  it("limita a 64 redes", () => {
    const lineas = Array.from({ length: 70 }, (_, i) => `${(i % 13) + 1}:${2412 + i * 5} MHz:50:20 Mbit/s`);
    const texto = lineas.join("\n");

    const resultado = parsearEscaneoWifi(texto);
    expect(resultado.length).toBe(64);
  });

  it("texto basura devuelve array vacío", () => {
    expect(parsearEscaneoWifi("basura aleatoria")).toEqual([]);
    expect(parsearEscaneoWifi("")).toEqual([]);
  });
});