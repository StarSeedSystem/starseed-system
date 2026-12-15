import type { EscaneoWifi } from "./wifi";

/** Parsea la salida de `nmcli -t -f freq,chan,signal` o similar. */
export function parsearNmcli(texto: string): EscaneoWifi[] {
  const lineas = texto.trim().split("\n");
  return lineas
    .map((linea) => {
      const partes = linea.split(":");
      if (partes.length < 3) return null;
      const [freq, chan, signal] = partes;
      return {
        frecuenciaMhz: parseFloat(freq),
        canal: parseInt(chan, 10),
        rssi: parseFloat(signal),
      };
    })
    .filter((s): s is EscaneoWifi => s !== null);
}

/** Parsea la salida de `iw dev wlan0 scan` o similar. */
export function parsearIw(texto: string): EscaneoWifi[] {
  const escaneos: EscaneoWifi[] = [];
  let actual: Partial<EscaneoWifi> = {};

  for (const linea of texto.split("\n")) {
    if (linea.includes("freq:")) actual.frecuenciaMhz = parseFloat(linea.split(":")[1]);
    if (linea.includes("signal:")) actual.rssi = parseFloat(linea.split(":")[1]);
    if (linea.includes("primary channel:")) actual.canal = parseInt(linea.split(":")[1], 10);
    
    if (linea.trim() === "" && Object.keys(actual).length > 0) {
      escaneos.push(actual as EscaneoWifi);
      actual = {};
    }
  }
  if (Object.keys(actual).length > 0) escaneos.push(actual as EscaneoWifi);
  return escaneos;
}

/** Función maestra que detecta el formato y parsea. */
export function parsearEscaneoWifi(texto: string): EscaneoWifi[] {
  if (texto.includes("freq:") && texto.includes("signal:")) return parsearIw(texto);
  if (texto.includes(":")) return parsearNmcli(texto);
  return [];
}
