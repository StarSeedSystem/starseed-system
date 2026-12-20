/**
 * StarSeed OS — Red Mesh Meshtastic · TIEMPO EN EL AIRE LoRa (SIM1220-D5).
 * ============================================================================
 * Antes el presupuesto de duty cycle usaba una tabla fija de ms por trozo que
 * se quedaba corta en los presets lentos (LONG_MODERATE 3 200 ms frente a
 * ≈ 6 230 reales; LONG_SLOW 4 500 frente a ≈ 11 150): el cubo gastaba el doble
 * de aire del que creía. Aquí se calcula con la fórmula de Semtech.
 *
 * Fuente: Semtech SX1276/77/78/79 datasheet §4.1.1.6 y AN1200.13 («LoRa Modem
 * Designer's Guide»):
 *   Tsím = 2^SF / BW
 *   Tpreámbulo = (n_preámbulo + 4,25) · Tsím
 *   n_carga = 8 + max(ceil((8·PL − 4·SF + 28 + 16·CRC − 20·IH) / (4·(SF − 2·DE))) · CR, 0)
 *   con CR = 5…8 (4/5…4/8), IH = 1 si la cabecera es implícita, DE = 1 con
 *   «Low Data Rate Optimize» (obligatorio cuando Tsím ≥ 16 ms).
 *
 * Módulo PURO (sin imports, sin react/navegador). Nunca lanza.
 */

export interface ParametrosLora {
  /** Factor de ensanchamiento 5…12. */
  sf: number;
  /** Ancho de banda en kHz (125, 250, 500…). */
  bwKhz: number;
  /** Tasa de codificación como denominador: 5 = 4/5 … 8 = 4/8. */
  cr: number;
  /** Símbolos de preámbulo programados (Meshtastic usa 16). Por defecto 16. */
  preambulo?: number;
  /** Cabecera explícita (la de Meshtastic). Por defecto true. */
  cabeceraExplicita?: boolean;
  /** CRC de carga activado (Meshtastic lo activa). Por defecto true. */
  crc?: boolean;
  /** Low Data Rate Optimize; si no se indica, se activa cuando Tsím ≥ 16 ms (como el firmware/RadioLib). */
  ldro?: boolean;
}

/** Preámbulo que programa Meshtastic en todos sus presets (RadioInterface: preambleLength = 16). */
export const MESHTASTIC_PREAMBULO_SIMBOLOS = 16;

/**
 * Bytes que añade Meshtastic alrededor de nuestro sobre en el paquete LoRa:
 * cabecera de radio de 16 B (to, from, id, flags, hash de canal, next_hop,
 * relay_node) + el protobuf `Data` que envuelve la carga (portnum 256 = 3 B,
 * etiqueta y longitud de `payload` = 3 B, y 2 B de margen por campos
 * opcionales como `bitfield`). El cifrado AES-CTR no añade bytes.
 */
export const MESHTASTIC_SOBRECARGA_BYTES = 16 + 3 + 3 + 2;

/**
 * SF/BW/CR de cada ModemPreset de Meshtastic (firmware `RadioInterface.cpp`,
 * los mismos que `src/lib/network/radios/meshtastic.ts`).
 */
export const MESHTASTIC_PRESET_LORA: Readonly<Record<string, { sf: number; bwKhz: number; cr: number }>> = {
  SHORT_TURBO: { sf: 7, bwKhz: 500, cr: 5 },
  SHORT_FAST: { sf: 7, bwKhz: 250, cr: 5 },
  SHORT_SLOW: { sf: 8, bwKhz: 250, cr: 5 },
  MEDIUM_FAST: { sf: 9, bwKhz: 250, cr: 5 },
  MEDIUM_SLOW: { sf: 10, bwKhz: 250, cr: 5 },
  LONG_TURBO: { sf: 11, bwKhz: 500, cr: 8 },
  LONG_FAST: { sf: 11, bwKhz: 250, cr: 5 },
  LONG_MODERATE: { sf: 11, bwKhz: 125, cr: 8 },
  LONG_SLOW: { sf: 12, bwKhz: 125, cr: 8 },
};

/**
 * (SIM1220-D5) Tiempo en el aire (ms, sin redondear) de un paquete LoRa de
 * `bytes` de carga. Parámetros imposibles → 0 (no se inventa).
 */
export function loraAirtimeMs(p: ParametrosLora, bytes: number): number {
  const { sf, bwKhz, cr } = p;
  if (!(sf >= 5 && sf <= 12) || !(bwKhz > 0) || !(cr >= 5 && cr <= 8) || !(bytes >= 0)) return 0;
  const tSimMs = (2 ** sf / (bwKhz * 1000)) * 1000;
  const de = (p.ldro ?? tSimMs >= 16) ? 1 : 0;
  const ih = p.cabeceraExplicita === false ? 1 : 0;
  const crc = p.crc === false ? 0 : 1;
  const preambulo = p.preambulo ?? MESHTASTIC_PREAMBULO_SIMBOLOS;
  const num = 8 * bytes - 4 * sf + 28 + 16 * crc - 20 * ih;
  const simbolosCarga = 8 + Math.max(Math.ceil(num / (4 * (sf - 2 * de))) * cr, 0);
  return (preambulo + 4.25) * tSimMs + simbolosCarga * tSimMs;
}

/**
 * (SIM1220-D5) Aire (ms, redondeado hacia arriba) de una trama StarSeed de
 * `bytesTrama` enviada por Meshtastic con el preset dado: preámbulo 16,
 * cabecera explícita, CRC, LDRO cuando toca y la sobrecarga de Meshtastic.
 * Preset desconocido → null.
 */
export function airtimeTramaMeshtasticMs(preset: string, bytesTrama: number): number | null {
  const lora = MESHTASTIC_PRESET_LORA[preset];
  if (!lora) return null;
  return Math.ceil(loraAirtimeMs(lora, bytesTrama + MESHTASTIC_SOBRECARGA_BYTES));
}
