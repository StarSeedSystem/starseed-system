import type { EscaneoWifi } from "./wifi";

export function parsearNmcli(texto: string): EscaneoWifi[] {
  const resultados: EscaneoWifi[] = [];

  if (!texto || typeof texto !== "string") {
    return resultados;
  }

  const lineas = texto.split("\n");

  for (const linea of lineas) {
    const trimmed = linea.trim();
    if (!trimmed) continue;

    const canalMatch = trimmed.match(/^(\d+)\:/);
    if (!canalMatch) continue;

    const canal = parseInt(canalMatch[1], 10);
    if (Number.isNaN(canal) || canal < 1 || canal > 233) continue;

    let frecuenciaMhz: number | undefined;
    let anchoMhz: number | undefined;
    let rssi: number | undefined;

    const freqMatch = trimmed.match(/(\d+)\s*MHz/);
    if (freqMatch) {
      frecuenciaMhz = parseInt(freqMatch[1], 10);
    }

    const parts = trimmed.split(":");
    if (parts.length >= 3) {
      const signalPart = parts[parts.length - 2];
      const porcentaje = parseInt(signalPart, 10);
      if (!Number.isNaN(porcentaje) && porcentaje >= 0 && porcentaje <= 100) {
        rssi = Math.round(porcentaje / 2 - 100);
      }
    }

    const anchoMatch = trimmed.match(/:(\d+)\s*Mbit\/s/);
    if (anchoMatch) {
      anchoMhz = parseInt(anchoMatch[1], 10);
    }

    if (frecuenciaMhz || anchoMhz || rssi !== undefined) {
      resultados.push({ canal, frecuenciaMhz, anchoMhz, rssi });
    }
  }

  return resultados;
}

export function parsearIw(texto: string): EscaneoWifi[] {
  const resultados: EscaneoWifi[] = [];

  if (!texto || typeof texto !== "string") {
    return resultados;
  }

  const bloques = texto.split("BSS ");

  for (let i = 1; i < bloques.length; i++) {
    const bloque = bloques[i];

    if (!bloque.trim()) continue;

    let canal: number | undefined;
    let frecuenciaMhz: number | undefined;
    let rssi: number | undefined;

    const freqMatch = bloque.match(/freq:\s*(\d+)/);
    if (freqMatch) {
      const freqNum = parseInt(freqMatch[1], 10);
      if (!Number.isNaN(freqNum) && freqNum > 0) {
        frecuenciaMhz = freqNum;
      }
    }

    const signalMatch = bloque.match(/signal:\s*(-?[\d.]+)\s*dBm/);
    if (signalMatch) {
      const signalNum = parseFloat(signalMatch[1]);
      if (!Number.isNaN(signalNum)) {
        rssi = Math.round(signalNum);
      }
    }

    const canalMatch = bloque.match(/primary channel:\s*(\d+)/);
    if (canalMatch) {
      const canalNum = parseInt(canalMatch[1], 10);
      if (!Number.isNaN(canalNum) && canalNum >= 1 && canalNum <= 233) {
        canal = canalNum;
      }
    }

    if (frecuenciaMhz || rssi !== undefined || canal !== undefined) {
      resultados.push({ canal, frecuenciaMhz, rssi });
    }
  }

  return resultados;
}

export function parsearEscaneoWifi(texto: string): EscaneoWifi[] {
  if (!texto || typeof texto !== "string") {
    return [];
  }

  const lineas = texto.split("\n");
  const tieneBss = lineas.some((l) => l.trim().startsWith("BSS "));

  let resultados: EscaneoWifi[];

  if (tieneBss) {
    resultados = parsearIw(texto);
  } else {
    resultados = parsearNmcli(texto);
  }

  return resultados.slice(0, 64);
}