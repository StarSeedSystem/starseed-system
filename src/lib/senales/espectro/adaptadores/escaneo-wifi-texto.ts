import type { EscaneoWifi } from "./wifi";

const MAX_REDES = 64;

function parsearLineaNmcli(linea: string): EscaneoWifi | null {
  const partes = linea.split(":");
  if (partes.length < 4) return null;

  const canalStr = partes[0].trim();
  const frecuenciaStr = partes[1].trim();
  const signalStr = partes[2].trim();

  const canal = Number(canalStr);
  if (!Number.isFinite(canal) || canal <= 0) return null;

  const freqMatch = frecuenciaStr.match(/^(\d+)\s*MHz$/i);
  if (!freqMatch) return null;
  const frecuenciaMhz = Number(freqMatch[1]);
  if (!Number.isFinite(frecuenciaMhz) || frecuenciaMhz <= 0) return null;

  const signal = Number(signalStr);
  if (!Number.isFinite(signal) || signal < 0 || signal > 100) return null;

  const rssi = Math.round(signal / 2 - 100);

  return { canal, frecuenciaMhz, rssi };
}

export function parsearNmcli(texto: string): EscaneoWifi[] {
  const lineas = texto.split("\n");
  const resultados: EscaneoWifi[] = [];

  for (const linea of lineas) {
    const trim = linea.trim();
    if (!trim) continue;

    const escaneo = parsearLineaNmcli(trim);
    if (escaneo) {
      resultados.push(escaneo);
      if (resultados.length >= MAX_REDES) break;
    }
  }

  return resultados;
}

function parsearBloqueIw(lineas: string[]): EscaneoWifi | null {
  let frecuenciaMhz: number | undefined;
  let rssi: number | undefined;
  let canal: number | undefined;

  for (const linea of lineas) {
    const trim = linea.trim();

    if (trim.startsWith("freq:")) {
      const match = trim.match(/^freq:\s*(\d+)/);
      if (match) {
        const freq = Number(match[1]);
        if (Number.isFinite(freq) && freq > 0) frecuenciaMhz = freq;
      }
    } else if (trim.startsWith("signal:")) {
      const match = trim.match(/^signal:\s*(-?\d+\.?\d*)\s*dBm/);
      if (match) {
        const sig = Number(match[1]);
        if (Number.isFinite(sig)) rssi = Math.round(sig);
      }
    } else if (trim.startsWith("* primary channel:")) {
      const match = trim.match(/^\* primary channel:\s*(\d+)/);
      if (match) {
        const ch = Number(match[1]);
        if (Number.isFinite(ch) && ch > 0) canal = ch;
      }
    }
  }

  if (frecuenciaMhz === undefined || rssi === undefined) return null;

  return { canal, frecuenciaMhz, rssi };
}

export function parsearIw(texto: string): EscaneoWifi[] {
  const lineas = texto.split("\n");
  const resultados: EscaneoWifi[] = [];
  let bloqueActual: string[] = [];
  let enBloque = false;

  for (const linea of lineas) {
    const trim = linea.trim();

    if (trim.startsWith("BSS ")) {
      if (enBloque && bloqueActual.length > 0) {
        const escaneo = parsearBloqueIw(bloqueActual);
        if (escaneo) {
          resultados.push(escaneo);
          if (resultados.length >= MAX_REDES) break;
        }
      }
      enBloque = true;
      bloqueActual = [linea];
    } else if (enBloque) {
      bloqueActual.push(linea);
    }
  }

  if (enBloque && bloqueActual.length > 0 && resultados.length < MAX_REDES) {
    const escaneo = parsearBloqueIw(bloqueActual);
    if (escaneo) resultados.push(escaneo);
  }

  return resultados;
}

export function parsearEscaneoWifi(texto: string): EscaneoWifi[] {
  const lineas = texto.split("\n");
  const esIw = lineas.some((l) => l.trim().startsWith("BSS "));

  if (esIw) {
    return parsearIw(texto);
  }
  return parsearNmcli(texto);
}