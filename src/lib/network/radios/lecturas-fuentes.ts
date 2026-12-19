/**
 * lecturas-fuentes — de dónde salen las lecturas REALES del espectro que alimentan el detector y el espectrograma (RADUI1216).
 * ═══════════════════════════════════════════════════════════════════════════════
 * Convierte lo que ya mide el OS en `LecturaEspectro`:
 *   · el escaneo de Wi-Fi de la Mac (`/api/mando/radio-local`, solo en la propia Mac): canal + banda + RSSI + ruido;
 *   · las señales del espectrómetro (publicadas por la malla y de los adaptadores): `lecturasDeSenales` (cascada.ts);
 *   · las señales BLE de la app nativa: `lecturasDeSenalesBluetooth` (nuevo, usa RSSI y frecuencia central ISM 2,4 GHz).
 * No inventa nada: una red sin canal o sin banda no da frecuencia y se salta; una lectura sin RSSI no tiene potencia.
 * Módulo PURO.
 */

import type { RadioLocal } from "@/lib/mando/radio-local-tipos";
import type { SenalEspectro } from "@/lib/senales/espectro/tipos";
import { lecturasDeSenales } from "./cascada";
import type { LecturaEspectro } from "./tipos";
import { DetectedSignal } from "@/ai/astraura/mesh/signals";

const FRECUENCIA_BLE_KHZ = 2_400_000; // frecuencia central ISM 2,4 GHz para Bluetooth LE

export const FUENTE_WIFI_SISTEMA = "escaneo de Wi-Fi del sistema";
export const FUENTE_BLE_DIRECTO = "Bluetooth directo";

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

/** Convierte una señal BLE `DetectedSignal` a `SenalEspectro` usando la frecuencia central ISM 2,4 GHz. */
function señalBleASenalEspectro(senal: DetectedSignal): SenalEspectro {
  return {
    id: `ble:${senal.id}`,
    medio: "bluetooth",
    banda: "2,4 GHz",
    frecuenciaKhz: FRECUENCIA_BLE_KHZ,
    anchoKhz: null,
    fuerzaDbm: senal.rssi,
    calidad: senal.quality,
    origen: "medida",
    capa: "comunidad",
    fuente: FUENTE_BLE_DIRECTO,
    medidoEn: senal.lastHeard ?? Date.now(),
    zona: null,
    vinculo: undefined,
    compatibles: [],
  };
}

/** Convierte un array de señales BLE `DetectedSignal[]` a `LecturaEspectro[]`. */
export function lecturasDeSenalesBluetooth(senales: readonly DetectedSignal[]): LecturaEspectro[] {
  return lecturasDeSenales(senales.map(señalBleASenalEspectro));
}
