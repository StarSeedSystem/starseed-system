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

/** Convierte un DetectedSignal (de la radio nativa: Wi-Fi o BLE) a LecturaEspectro.
 *  Solo entra si tiene canal y RSSI: lo demás se descarta (no se inventa). */
export function detectedSignalToLecturaEspectro(
  señal: DetectedSignal,
  ahora: number,
): LecturaEspectro | null {
  const canal = señal.metrics?.find((m) => m.label === "Canal")?.value;
  const anchoMHz = señal.metrics?.find((m) => m.label === "Banda y ancho")?.value;
  const rssi = señal.metrics?.find((m) => m.label === "Señal")?.value;
  if (canal === null || rssi === null) return null;
  const rssiDbm = parseInt(rssi, 10);
  const anchoKhz = anchoMHz ? parseInt(anchoMHz, 10) * 1000 : null;
  const banda = señal.label.includes("Wi-Fi")
    ? (señal.label.includes("2,4") ? "2,4 GHz" : señal.label.includes("5 GHz") ? "5 GHz" : "6 GHz")
    : null;
  const freq = frecuenciaCanalWifiKhz(banda, Number(canal));
  if (freq === null) return null;
  return {
    frecuenciaKhz: freq,
    anchoKhz,
    potenciaDbm: rssiDbm,
    ruidoDbm: null,
    origen: "medida",
    fuente: señal.label,
    medidoEn: ahora,
    propia: false,
  };
}

/** Junta las lecturas de todas las fuentes y dice, de cada una, si aportó algo o por qué no. */
export function juntarLecturas(
  entrada: { radioLocal: RadioLocal | null | undefined; radioLocalDisponible: boolean; senales: readonly SenalEspectro[]; senalesEstado: string; senalesMotivo?: string },
): { lecturas: LecturaEspectro[]; fuentes: FuenteEspectroInfo[] } {
  const delSistema = lecturasDeRadioLocal(entrada.radioLocal);
  const deSenales = lecturasDeSenales(entrada.senales);
  const fuentes: FuenteEspectroInfo[] = [
    entrada.radioLocalDisponible
      ? { id: "wifi-sistema", etiqueta: "Escaneo de Wi-Fi del sistema", estado: delSistema.length ? "con-lecturas" : "sin-lecturas", motivo: delSistema.length ? "redes cercanas con canal y RSSI" : "el sistema no devolvió redes con canal y RSSI", lecturas: delSistema.length }
      : { id: "wifi-sistema", etiqueta: "Escaneo de Wi-Fi del sistema", estado: "no-disponible", motivo: "solo se lee desde la propia Mac (Genesis local); en el navegador o el móvil no hay escaneo", lecturas: 0 },
    entrada.senalesEstado === "ok"
      ? { id: "senales-publicadas", etiqueta: "Señales publicadas por la malla", estado: deSenales.length ? "con-lecturas" : "sin-lecturas", motivo: deSenales.length ? "señales con frecuencia y potencia" : (entrada.senalesMotivo ?? "nadie ha publicado señales con frecuencia y potencia"), lecturas: deSenales.length }
      : { id: "senales-publicadas", etiqueta: "Señales publicadas por la malla", estado: "no-disponible", motivo: entrada.senalesMotivo ?? `no se pudo leer (${entrada.senalesEstado})`, lecturas: 0 },
  ];
  return { lecturas: [...delSistema, ...deSenales], fuentes };
}
