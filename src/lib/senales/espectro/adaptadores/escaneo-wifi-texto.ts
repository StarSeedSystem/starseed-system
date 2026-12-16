/**
 * escaneo-wifi-texto — parser puro de texto de escaneo Wi-Fi nativo (MAP1214B).
 * Convierte la salida de `nmcli` e `iw` a `EscaneoWifi[]` sin ejecutar comandos.
 * Puro: sin React, sin red, sin `node:*`, sin SSID/BSSID.
 */

import type { EscaneoWifi } from "./wifi";

const MAX_REDES = 64;

/**
 * Convierte porcentaje de señal (0-100) a dBm usando la fórmula inversa de NetworkManager.
 * 100% → -50 dBm, 0% → -100 dBm
 */
function signalPercentToDbm(percent: number): number {
  return Math.round(percent / 2 - 100);
}

/**
 * Parsea la salida de `nmcli -t -f CHAN,FREQ,SIGNAL,RATE dev wifi list`.
 * Formato: líneas separadas por ':' con '\:' escapado.
 * Ejemplo: `6:2437 MHz:78:130 Mbit/s`
 */
export function parsearNmcli(texto: string): EscaneoWifi[] {
  if (!texto || !texto.trim()) return [];

  const lineas = texto.trim().split("\n");
  const resultados: EscaneoWifi[] = [];

  for (const linea of lineas) {
    if (!linea.trim()) continue;

    // Manejar dos puntos escapados: reemplazar '\:' por un placeholder temporal
    const lineaProcesada = linea.replace(/\\:/g, "\u0000");
    const partes = lineaProcesada.split(":");

    if (partes.length < 4) continue;

    // Restaurar dos puntos en las partes
    const canalStr = partes[0].replace(/\u0000/g, ":");
    const freqStr = partes[1].replace(/\u0000/g, ":");
    const signalStr = partes[2].replace(/\u0000/g, ":");
    const rateStr = partes[3].replace(/\u0000/g, ":");

    const canal = Number.parseInt(canalStr, 10);
    if (!Number.isFinite(canal) || canal <= 0) continue;

    // Extraer número de frecuencia (formato: "2437 MHz")
    const freqMatch = freqStr.match(/^(\d+)\s*MHz$/i);
    if (!freqMatch) continue;
    const frecuenciaMhz = Number.parseInt(freqMatch[1], 10);
    if (!Number.isFinite(frecuenciaMhz) || frecuenciaMhz <= 0) continue;

    // Signal es porcentaje 0-100
    const signalPercent = Number.parseInt(signalStr, 10);
    if (!Number.isFinite(signalPercent) || signalPercent < 0 || signalPercent > 100) continue;

    // Rate: extraer número (formato: "130 Mbit/s" o "130:00 Mbit/s" con escape)
    const rateMatch = rateStr.match(/^(\d+)/);
    if (!rateMatch) continue;
    const anchoMhz = Number.parseInt(rateMatch[1], 10);
    if (!Number.isFinite(anchoMhz) || anchoMhz <= 0) continue;

    const rssi = signalPercentToDbm(signalPercent);

    resultados.push({
      canal,
      frecuenciaMhz,
      anchoMhz,
      rssi,
    });

    if (resultados.length >= MAX_REDES) break;
  }

  return resultados;
}

/**
 * Parsea la salida de `iw dev <if> scan`.
 * Cada bloque empieza por `BSS ` y trae líneas `freq: <MHz>` y `signal: <dBm>`.
 * El canal se deduce de `* primary channel: <n>` si aparece.
 * NO guarda BSS (MAC) ni SSID.
 */
export function parsearIw(texto: string): EscaneoWifi[] {
  if (!texto || !texto.trim()) return [];

  const resultados: EscaneoWifi[] = [];
  const bloques = texto.split(/\n(?=BSS\s)/);

  for (const bloque of bloques) {
    if (!bloque.trim().startsWith("BSS ")) continue;

    let frecuenciaMhz: number | undefined;
    let rssi: number | undefined;
    let canal: number | undefined;

    const lineas = bloque.split("\n");
    for (const linea of lineas) {
      const trimmed = linea.trim();

      // freq: 5180
      if (trimmed.startsWith("freq:")) {
        const match = trimmed.match(/^freq:\s*(\d+)/);
        if (match) {
          const freq = Number.parseInt(match[1], 10);
          if (Number.isFinite(freq) && freq > 0) frecuenciaMhz = freq;
        }
      }

      // signal: -62.00 dBm
      else if (trimmed.startsWith("signal:")) {
        const match = trimmed.match(/^signal:\s*([-\d.]+)\s*dBm/);
        if (match) {
          const signal = Number.parseFloat(match[1]);
          if (Number.isFinite(signal)) rssi = Math.round(signal);
        }
      }

      // * primary channel: 36
      else if (trimmed.startsWith("* primary channel:")) {
        const match = trimmed.match(/^\* primary channel:\s*(\d+)/);
        if (match) {
          const ch = Number.parseInt(match[1], 10);
          if (Number.isFinite(ch) && ch > 0) canal = ch;
        }
      }
    }

    // Solo agregar si tenemos al menos frecuencia o signal
    if (frecuenciaMhz !== undefined || rssi !== undefined) {
      const escaneo: EscaneoWifi = {};
      if (frecuenciaMhz !== undefined) escaneo.frecuenciaMhz = frecuenciaMhz;
      if (rssi !== undefined) escaneo.rssi = rssi;
      if (canal !== undefined) escaneo.canal = canal;

      resultados.push(escaneo);

      if (resultados.length >= MAX_REDES) break;
    }
  }

  return resultados;
}

/**
 * Detecta el formato y parsea automáticamente.
 * - Si contiene líneas que empiezan por `BSS ` → usa `parsearIw`
 * - Si no → usa `parsearNmcli`
 * Limita a 64 redes.
 */
export function parsearEscaneoWifi(texto: string): EscaneoWifi[] {
  if (!texto || !texto.trim()) return [];

  // Detectar formato iw: buscar líneas que empiecen por "BSS "
  const esFormatoIw = texto.split("\n").some((linea) => linea.trimStart().startsWith("BSS "));

  if (esFormatoIw) {
    return parsearIw(texto);
  }

  return parsearNmcli(texto);
}