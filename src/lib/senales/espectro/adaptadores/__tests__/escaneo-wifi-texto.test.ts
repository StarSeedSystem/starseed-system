import { describe, it, expect } from "vitest";
import { parsearNmcli, parsearIw, parsearEscaneoWifi } from "../escaneo-wifi-texto";

describe("adaptador de escaneo wifi de texto", () => {
  it("parsea salida de nmcli correctamente", () => {
    const nmcli = `6:2437 MHz:78:130 Mbit/s
1:2412 MHz:50:54 Mbit/s`;
    const resultado = parsearNmcli(nmcli);
    
    expect(resultado).toHaveLength(2);
    expect(resultado[0]).toEqual({ canal: 6, frecuenciaMhz: 2437, rssi: -61 });
    expect(resultado[1]).toEqual({ canal: 1, frecuenciaMhz: 2412, rssi: -75 });
  });

  it("parsea salida de iw correctamente", () => {
    const iw = `BSS 00:11:22:33:44:55(on wlan0)
    SSID: mi-red
    freq: 2437
    * primary channel: 6
    signal: -62.00 dBm
BSS aa:bb:cc:dd:ee:ff(on wlan0)
    SSID: otra-red
    freq: 5180
    * primary channel: 36
    signal: -80.00 dBm`;
    const resultado = parsearIw(iw);
    
    expect(resultado).toHaveLength(2);
    expect(resultado[0]).toEqual({ canal: 6, frecuenciaMhz: 2437, rssi: -62 });
    expect(resultado[1]).toEqual({ canal: 36, frecuenciaMhz: 5180, rssi: -80 });
  });

  it("detecta formato y limita a 64 redes", () => {
    const nmcli = "6:2437 MHz:78:130 Mbit/s\n".repeat(70);
    const resultado = parsearEscaneoWifi(nmcli);
    expect(resultado).toHaveLength(64);
  });
});
