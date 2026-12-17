import { describe, expect, it } from "vitest";
import { PRESET_SPECS } from "@/ai/astraura/mesh/antennas";
import {
  ANCHOS_WIFI_MHZ, bitrateLoraBps, canalesDelBloque, modulacionesWifi, PHY_BLE, sensibilidadLoraDbm, tasaWifiMbps, tiempoEnAireLoraMs,
} from "../modulaciones";
import { PRESETS_MESHTASTIC } from "../meshtastic";

describe("tasas Wi-Fi (fórmula del estándar)", () => {
  it("HE 20 MHz, 1 flujo, guarda 0,8 µs: 8,6 … 143,4 Mbps (tabla de 802.11ax)", () => {
    expect(tasaWifiMbps("he", 0, 20)).toBe(8.6);
    expect(tasaWifiMbps("he", 7, 20)).toBe(86.0);
    expect(tasaWifiMbps("he", 11, 20)).toBe(143.4);
  });
  it("HT MCS 7: 65 Mbps a 20 MHz y 135 a 40 MHz con guarda corta", () => {
    expect(tasaWifiMbps("ht", 7, 20, 1, true)).toBe(72.2);
    expect(tasaWifiMbps("ht", 7, 20)).toBe(65);
    expect(tasaWifiMbps("ht", 7, 40)).toBe(135);
  });
  it("VHT MCS 9 a 80 MHz = 390 Mbps; a 20 MHz con 1 flujo no existe", () => {
    expect(tasaWifiMbps("vht", 9, 80)).toBe(390);
    expect(tasaWifiMbps("vht", 9, 20)).toBeNull();
    expect(tasaWifiMbps("vht", 9, 20, 3)).not.toBeNull();
  });
  it("EHT 320 MHz MCS 13 supera a HE 160 MHz MCS 11", () => {
    expect(tasaWifiMbps("eht", 13, 320)!).toBeGreaterThan(tasaWifiMbps("he", 11, 160)!);
  });
  it("rechaza lo que el estándar no tiene", () => {
    expect(tasaWifiMbps("ht", 8, 20)).toBeNull();
    expect(tasaWifiMbps("he", 12, 20)).toBeNull();
    expect(tasaWifiMbps("he", 5, 30)).toBeNull();
    expect(tasaWifiMbps("he", 5, 20, 0)).toBeNull();
    expect(tasaWifiMbps("he", -1, 20)).toBeNull();
  });
  it("6 GHz solo HE y EHT; 2,4 GHz tope de 40 MHz", () => {
    expect(modulacionesWifi("6g").map((m) => m.id)).toEqual(["wifi-he", "wifi-eht"]);
    expect(ANCHOS_WIFI_MHZ["2g4"]).toEqual([20, 40]);
  });
});

describe("bloques de canales unidos", () => {
  it("5 GHz: 36 con 80 MHz = 36–48; 52 con 160 = 36–64 no (52 está en 36–64: sí)", () => {
    expect(canalesDelBloque("5g", 40, 80)).toEqual([36, 40, 44, 48]);
    expect(canalesDelBloque("5g", 52, 160)).toEqual([36, 40, 44, 48, 52, 56, 60, 64]);
    expect(canalesDelBloque("5g", 100, 160)?.length).toBe(8);
    expect(canalesDelBloque("5g", 149, 80)).toEqual([149, 153, 157, 161]);
    expect(canalesDelBloque("5g", 173, 40)).toEqual([173, 177]);
    expect(canalesDelBloque("5g", 149, 160)).toBeNull();
  });
  it("5 GHz: un canal que no existe no da bloque", () => {
    expect(canalesDelBloque("5g", 38, 20)).toBeNull();
    expect(canalesDelBloque("5g", 36, 33)).toBeNull();
  });
  it("6 GHz: bloques alineados desde el canal 1", () => {
    expect(canalesDelBloque("6g", 5, 40)).toEqual([1, 5]);
    expect(canalesDelBloque("6g", 9, 80)).toEqual([1, 5, 9, 13]);
    expect(canalesDelBloque("6g", 21, 320)?.length).toBe(16);
    expect(canalesDelBloque("6g", 2, 20)).toBeNull();
    expect(canalesDelBloque("6g", 233, 80)).toBeNull();
  });
  it("2,4 GHz: 20 MHz uno; 40 MHz primario + 4; el 14 solo a 20 MHz", () => {
    expect(canalesDelBloque("2g4", 6, 20)).toEqual([6]);
    expect(canalesDelBloque("2g4", 1, 40)).toEqual([1, 5]);
    expect(canalesDelBloque("2g4", 11, 40)).toEqual([7, 11]);
    expect(canalesDelBloque("2g4", 14, 40)).toBeNull();
    expect(canalesDelBloque("2g4", 14, 20)).toEqual([14]);
  });
});

describe("LoRa", () => {
  it("la tasa calculada de cada preset coincide con la tabla ya existente del repo (PRESET_SPECS)", () => {
    for (const p of PRESETS_MESHTASTIC) {
      const kbps = bitrateLoraBps(p.sf, p.bwKhz, p.cr) / 1000;
      expect(Math.abs(kbps - PRESET_SPECS[p.clave].kbps) / PRESET_SPECS[p.clave].kbps, p.clave).toBeLessThan(0.02); // la tabla del repo redondea a 2 decimales (0,34 frente a 0,336)
    }
  });
  it("LongFast ≈ 1,07 kbps", () => {
    expect(bitrateLoraBps(11, 250, 5)).toBeCloseTo(1074.2, 0);
  });
  it("sensibilidad = –174 + 10·log10(BW) + 6 + SNR: SF12 125 kHz ≈ –137 dBm; SF7 125 kHz ≈ –124,5", () => {
    expect(sensibilidadLoraDbm(12, 125)).toBe(-137);
    expect(sensibilidadLoraDbm(7, 125)).toBe(-124.5);
    expect(sensibilidadLoraDbm(5, 125)).toBeNull();
  });
  it("tiempo en el aire de las calculadoras de Semtech: SF7/125/4:5 con 10 bytes ≈ 41,2 ms; SF12 ≈ 991 ms", () => {
    expect(tiempoEnAireLoraMs({ sf: 7, bwKhz: 125, cr: 5, bytes: 10 })).toBeCloseTo(41.2, 0);
    expect(tiempoEnAireLoraMs({ sf: 12, bwKhz: 125, cr: 5, bytes: 10 })).toBeCloseTo(991.2, 0);
  });
  it("más SF = más aire; más BW = menos aire", () => {
    const a = tiempoEnAireLoraMs({ sf: 9, bwKhz: 125, cr: 5, bytes: 50 });
    expect(tiempoEnAireLoraMs({ sf: 10, bwKhz: 125, cr: 5, bytes: 50 })).toBeGreaterThan(a);
    expect(tiempoEnAireLoraMs({ sf: 9, bwKhz: 250, cr: 5, bytes: 50 })).toBeLessThan(a);
  });
  it("parámetros fuera de rango no lanzan: devuelven 0", () => {
    expect(bitrateLoraBps(13, 125, 5)).toBe(0);
    expect(tiempoEnAireLoraMs({ sf: 7, bwKhz: 0, cr: 5, bytes: 10 })).toBe(0);
  });
});

describe("BLE", () => {
  it("cuatro PHY con 1, 2, 0,5 y 0,125 Mbps", () => {
    expect(PHY_BLE.map((p) => p.kbpsNominal)).toEqual([1000, 2000, 500, 125]);
  });
});
