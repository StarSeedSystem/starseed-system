import type { EscaneoWifi } from "./wifi";

/**
 * Parsea la salida de `nmcli -t -f CHAN,FREQ,SIGNAL,RATE dev wifi list`
 * Formato esperado: "6:2437 MHz:78:130 Mbit/s"
 * RSSI = round(SIGNAL / 2 - 100)
 */
export function parsearNmcli(texto: string): EscaneoWifi[] {
  const lineas = texto.split("\n");
  const resultado: EscaneoWifi[] = [];

  for (const linea of lineas) {
    if (!linea.trim()) continue;
    const partes = linea.split(":");
    // nmcli puede escapar ':' como '\:', necesitamos manejarlo pero el ejemplo parece simple
    // nmcli -t escapa los separadores del campo, para un parsing sencillo asumimos el formato indicado
    if (partes.length < 3) continue;

    const canalStr = partes[0].trim();
    const freqStr = partes[1].trim(); // "2437 MHz"
    const signalStr = partes[2].trim(); // "78"

    const canal = parseInt(canalStr, 10);
    const frecuenciaMhz = parseInt(freqStr, 10);
    const signalPercent = parseInt(signalStr, 10);

    if (isNaN(canal) || isNaN(frecuenciaMhz) || isNaN(signalPercent)) continue;

    const rssi = Math.round(signalPercent / 2 - 100);

    resultado.push({ canal, frecuenciaMhz, rssi });
  }

  return resultado;
}

/**
 * Parsea la salida de `iw dev <if> scan`
 * Busca bloques que empiezan por "BSS ", extrae freq y signal
 */
export function parsearIw(texto: string): EscaneoWifi[] {
  const bloques = texto.split(/^BSS /m);
  const resultado: EscaneoWifi[] = [];

  for (const bloque of bloques) {
    if (!bloque.trim()) continue;

    const lineas = bloque.split("\n");
    let canal: number | undefined;
    let frecuenciaMhz: number | undefined;
    let rssi: number | undefined;

    for (const linea of lineas) {
      const trimLinea = linea.trim();
      if (trimLinea.startsWith("freq:")) {
        frecuenciaMhz = parseInt(trimLinea.split(":")[1].trim(), 10);
      } else if (trimLinea.startsWith("* primary channel:")) {
        canal = parseInt(trimLinea.split(":")[1].trim(), 10);
      } else if (trimLinea.startsWith("signal:")) {
        // "signal: -62.00 dBm"
        const signalMatch = trimLinea.match(/signal:\s*(-?\d+(\.\d+)?)/);
        if (signalMatch) {
          rssi = Math.round(parseFloat(signalMatch[1]));
        }
      }
    }

    if (frecuenciaMhz !== undefined) {
      resultado.push({ canal, frecuenciaMhz, rssi });
    }
  }

  return resultado;
}

export function parsearEscaneoWifi(texto: string): EscaneoWifi[] {
  let redes: EscaneoWifi[] = [];
  if (texto.includes("BSS ")) {
    redes = parsearIw(texto);
  } else {
    redes = parsearNmcli(texto);
  }
  return redes.slice(0, 64);
}
