/**
 * lecturas-fuentes — de dónde salen las lecturas REALES del espectro que alimentan el detector y el espectrograma (RADUI1216).
 * ═══════════════════════════════════════════════════════════════════════════════
 * Convierte lo que ya mide el OS en `LecturaEspectro`:
 *   · el escaneo de Wi-Fi de la Mac (`/api/mando/radio-local`, solo en la propia Mac): canal + banda + RSSI + ruido;
 *   · las señales del espectrómetro (publicadas por la malla y de los adaptadores): `lecturasDeSenales` (cascada.ts).
 * No inventa nada: una red sin canal o sin banda no da frecuencia y se salta; una lectura sin RSSI no tiene potencia.
 * Módulo PURO.
 */

import type { RadioLocal } from "@/lib/mando/radio-local-tipos";
import type { SenalEspectro } from "@/lib/senales/espectro/tipos";
import type { DetectedSignal } from "@/ai/astraura/mesh/signals";
import { lecturasDeSenales } from "./cascada";
import type { LecturaEspectro } from "./tipos";

export const FUENTE_WIFI_SISTEMA = "escaneo de Wi-Fi del sistema";
export const FUENTE_WIFI_NATIVA = "Wi-Fi nativo del aparato";
export const FUENTE_BLE_NATIVA = "Bluetooth LE nativo del aparato";

/**
 * Frecuencia central (kHz) de un canal Wi-Fi.
 * Fuente: IEEE 802.11-2020: 2,4 GHz = 2407 + 5·n MHz (canal 14 = 2484 MHz); 5 GHz = 5000 + 5·n MHz;
 * 6 GHz (802.11ax) = 5950 + 5·n MHz. Null si el canal no existe en esa banda.
 */
export function frecuenciaCanalWifiKhz(banda: "2,4 GHz" | "5 GHz" | "6 GHz" | null, canal: number | null): number | null {
  if (!banda || canal === null || !Number.isInteger(canal) || canal < 1) return null;
  if (banda === "2,4 GHz") return canal === 14 ? 2484000 : canal <= 13 ? (2407 + 5 * canal) * 1000 : null;
  if (banda === "5 GHz") return canal <= 177 ? (5000 + 5 * canal) * 1000 : null;
  return canal <= 233 ? (5950 + 5 * canal) * 1000 : null;
}

/** Frecuencia central de BLE en kHz (banda 2,4 GHz, centro ~2440 MHz). */
export const FRECUENCIA_BLE_KHZ = 2_440_000;
/** Ancho de canal BLE en kHz (2 MHz). */
export const ANCHO_BLE_KHZ = 2_000;

/** Extrae canal, banda, ancho, RSSI y ruido de las métricas de una señal Wi-Fi nativa. */
function extraerMetricasWifi(senal: DetectedSignal): { canal: number | null; banda: "2,4 GHz" | "5 GHz" | "6 GHz" | null; anchoKhz: number | null; rssi: number | null; ruido: number | null } {
  let canal: number | null = null;
  let banda: "2,4 GHz" | "5 GHz" | "6 GHz" | null = null;
  let anchoKhz: number | null = null;
  let rssi: number | null = null;
  let ruido: number | null = null;

  for (const m of senal.metrics) {
    if (m.label === "Canal") {
      const n = Number.parseInt(m.value, 10);
      if (Number.isFinite(n)) canal = n;
    } else if (m.label === "Banda y ancho") {
      // Formato: "2,4 GHz · 20 MHz" o "5 GHz · 80 MHz"
      const partes = m.value.split("·").map((p) => p.trim());
      if (partes[0]) banda = partes[0] as "2,4 GHz" | "5 GHz" | "6 GHz";
      if (partes[1]) {
        const mAncho = partes[1].match(/(\d+)\s*MHz/);
        if (mAncho) anchoKhz = Number.parseInt(mAncho[1], 10) * 1000;
      }
    } else if (m.label === "Señal") {
      const n = Number.parseInt(m.value.replace("dBm", "").trim(), 10);
      if (Number.isFinite(n)) rssi = n;
    } else if (m.label === "Ruido") {
      const n = Number.parseInt(m.value.replace("dBm", "").trim(), 10);
      if (Number.isFinite(n)) ruido = n;
    }
  }
  return { canal, banda, anchoKhz, rssi, ruido };
}

/** Convierte señales Wi-Fi nativas del aparato a LecturaEspectro. */
export function lecturasDeSenalesNativasWifi(senales: readonly DetectedSignal[]): LecturaEspectro[] {
  const out: LecturaEspectro[] = [];
  for (const s of senales) {
    if (s.antenna !== "ip") continue; // solo Wi-Fi del sistema (antena "ip")
    const { canal, banda, anchoKhz, rssi, ruido } = extraerMetricasWifi(s);
    const f = frecuenciaCanalWifiKhz(banda, canal);
    if (f === null || rssi === null) continue;
    out.push({
      frecuenciaKhz: f,
      anchoKhz,
      potenciaDbm: rssi,
      ruidoDbm: ruido,
      fuente: FUENTE_WIFI_NATIVA,
      medidoEn: s.lastHeard ?? Date.now(),
      origen: "medida",
    });
  }
  return out;
}

/** Convierte señales BLE nativas del aparato a LecturaEspectro. */
export function lecturasDeSenalesNativasBle(senales: readonly DetectedSignal[]): LecturaEspectro[] {
  const out: LecturaEspectro[] = [];
  for (const s of senales) {
    if (s.antenna !== "ble") continue; // solo BLE nativo
    let rssi: number | null = null;
    for (const m of s.metrics) {
      if (m.label === "Señal") {
        const n = Number.parseInt(m.value.replace("dBm", "").trim(), 10);
        if (Number.isFinite(n)) rssi = n;
      }
    }
    if (rssi === null) continue;
    out.push({
      frecuenciaKhz: FRECUENCIA_BLE_KHZ,
      anchoKhz: ANCHO_BLE_KHZ,
      potenciaDbm: rssi,
      ruidoDbm: null,
      fuente: FUENTE_BLE_NATIVA,
      medidoEn: s.lastHeard ?? Date.now(),
      origen: "medida",
    });
  }
  return out;
}

/** Lecturas de las redes Wi-Fi cercanas que ve la Mac. La hora es la de la lectura (`radio.at`), no la de ahora. */
export function lecturasDeRadioLocal(radio: RadioLocal | null | undefined): LecturaEspectro[] {
  const w = radio?.wifi;
  if (!radio || !w) return [];
  const out: LecturaEspectro[] = [];
  const redes = [...(w.actual ? [w.actual] : []), ...w.cercanas];
  for (const r of redes) {
    const f = frecuenciaCanalWifiKhz(r.banda, r.canal);
    if (f === null || r.rssiDbm === null) continue;
    out.push({
      frecuenciaKhz: f, anchoKhz: r.anchoMHz !== null ? r.anchoMHz * 1000 : null, potenciaDbm: r.rssiDbm, ruidoDbm: r.ruidoDbm,
      fuente: FUENTE_WIFI_SISTEMA, medidoEn: radio.at, origen: "medida",
    });
  }
  return out;
}

export interface FuenteEspectroInfo { id: string; etiqueta: string; estado: "con-lecturas" | "sin-lecturas" | "no-disponible"; motivo: string; lecturas: number }

/** Junta las lecturas de todas las fuentes y dice, de cada una, si aportó algo o por qué no. */
export function juntarLecturas(
  entrada: {
    radioLocal: RadioLocal | null | undefined;
    radioLocalDisponible: boolean;
    senales: readonly SenalEspectro[];
    senalesEstado: string;
    senalesMotivo?: string;
    senalesNativas?: readonly DetectedSignal[];
    wifiNativoDisponible?: boolean;
    wifiNativoMotivo?: string;
    bleNativoDisponible?: boolean;
    bleNativoMotivo?: string;
  },
): { lecturas: LecturaEspectro[]; fuentes: FuenteEspectroInfo[] } {
  const delSistema = lecturasDeRadioLocal(entrada.radioLocal);
  const deSenales = lecturasDeSenales(entrada.senales);
  const deWifiNativo = lecturasDeSenalesNativasWifi(entrada.senalesNativas ?? []);
  const deBleNativo = lecturasDeSenalesNativasBle(entrada.senalesNativas ?? []);
  const fuentes: FuenteEspectroInfo[] = [
    entrada.radioLocalDisponible
      ? { id: "wifi-sistema", etiqueta: "Escaneo de Wi-Fi del sistema", estado: delSistema.length ? "con-lecturas" : "sin-lecturas", motivo: delSistema.length ? "redes cercanas con canal y RSSI" : "el sistema no devolvió redes con canal y RSSI", lecturas: delSistema.length }
      : { id: "wifi-sistema", etiqueta: "Escaneo de Wi-Fi del sistema", estado: "no-disponible", motivo: "solo se lee desde la propia Mac (Genesis local); en el navegador o el móvil no hay escaneo", lecturas: 0 },
    entrada.senalesEstado === "ok"
      ? { id: "senales-publicadas", etiqueta: "Señales publicadas por la malla", estado: deSenales.length ? "con-lecturas" : "sin-lecturas", motivo: deSenales.length ? "señales con frecuencia y potencia" : (entrada.senalesMotivo ?? "nadie ha publicado señales con frecuencia y potencia"), lecturas: deSenales.length }
      : { id: "senales-publicadas", etiqueta: "Señales publicadas por la malla", estado: "no-disponible", motivo: entrada.senalesMotivo ?? `no se pudo leer (${entrada.senalesEstado})`, lecturas: 0 },
    entrada.wifiNativoDisponible
      ? { id: "wifi-nativo", etiqueta: "Wi-Fi nativo del aparato", estado: deWifiNativo.length ? "con-lecturas" : "sin-lecturas", motivo: deWifiNativo.length ? "redes Wi-Fi con canal, banda y RSSI" : "la app nativa no reportó redes Wi-Fi con datos de espectro", lecturas: deWifiNativo.length }
      : { id: "wifi-nativo", etiqueta: "Wi-Fi nativo del aparato", estado: "no-disponible", motivo: entrada.wifiNativoMotivo ?? "la app nativa no está instalada o no tiene permiso de Wi-Fi", lecturas: 0 },
    entrada.bleNativoDisponible
      ? { id: "ble-nativo", etiqueta: "Bluetooth LE nativo del aparato", estado: deBleNativo.length ? "con-lecturas" : "sin-lecturas", motivo: deBleNativo.length ? "dispositivos BLE con RSSI" : "la app nativa no reportó dispositivos BLE con RSSI", lecturas: deBleNativo.length }
      : { id: "ble-nativo", etiqueta: "Bluetooth LE nativo del aparato", estado: "no-disponible", motivo: entrada.bleNativoMotivo ?? "la app nativa no está instalada o no tiene permiso de Bluetooth", lecturas: 0 },
  ];
  return { lecturas: [...delSistema, ...deSenales, ...deWifiNativo, ...deBleNativo], fuentes };
}
