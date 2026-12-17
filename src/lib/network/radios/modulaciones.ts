/**
 * modulaciones — tablas y cálculos de modulación por tecnología (RAD1216).
 * ═══════════════════════════════════════════════════════════════════════════════
 * Todo número lleva su fuente. Lo calculado sale de fórmulas publicadas, no de medidas inventadas.
 * Módulo PURO.
 */

import type { ModulacionRadio } from "./tipos";

/* ── Wi-Fi: tabla de MCS ─────────────────────────────────────────────────────── */

export interface McsWifi {
  mcs: number;
  modulacion: "BPSK" | "QPSK" | "16-QAM" | "64-QAM" | "256-QAM" | "1024-QAM" | "4096-QAM";
  bitsPorSimbolo: number;
  /** Tasa de codificación como fracción (1/2, 3/4, 2/3, 5/6). */
  codigo: number;
}

/** Fuente: IEEE 802.11-2020 (VHT, tabla 21-xx), 802.11ax-2021 (HE, tabla 27-xx) y 802.11be (EHT, MCS 12 y 13). */
export const TABLA_MCS_WIFI: readonly McsWifi[] = [
  { mcs: 0, modulacion: "BPSK", bitsPorSimbolo: 1, codigo: 1 / 2 },
  { mcs: 1, modulacion: "QPSK", bitsPorSimbolo: 2, codigo: 1 / 2 },
  { mcs: 2, modulacion: "QPSK", bitsPorSimbolo: 2, codigo: 3 / 4 },
  { mcs: 3, modulacion: "16-QAM", bitsPorSimbolo: 4, codigo: 1 / 2 },
  { mcs: 4, modulacion: "16-QAM", bitsPorSimbolo: 4, codigo: 3 / 4 },
  { mcs: 5, modulacion: "64-QAM", bitsPorSimbolo: 6, codigo: 2 / 3 },
  { mcs: 6, modulacion: "64-QAM", bitsPorSimbolo: 6, codigo: 3 / 4 },
  { mcs: 7, modulacion: "64-QAM", bitsPorSimbolo: 6, codigo: 5 / 6 },
  { mcs: 8, modulacion: "256-QAM", bitsPorSimbolo: 8, codigo: 3 / 4 },
  { mcs: 9, modulacion: "256-QAM", bitsPorSimbolo: 8, codigo: 5 / 6 },
  { mcs: 10, modulacion: "1024-QAM", bitsPorSimbolo: 10, codigo: 3 / 4 },
  { mcs: 11, modulacion: "1024-QAM", bitsPorSimbolo: 10, codigo: 5 / 6 },
  { mcs: 12, modulacion: "4096-QAM", bitsPorSimbolo: 12, codigo: 3 / 4 },
  { mcs: 13, modulacion: "4096-QAM", bitsPorSimbolo: 12, codigo: 5 / 6 },
];

export type EstandarWifi = "ht" | "vht" | "he" | "eht";

/** MCS máximo por estándar (por flujo espacial). Fuente: 802.11n (0–7), 802.11ac (0–9), 802.11ax (0–11), 802.11be (0–13). */
export const MCS_MAXIMO_WIFI: Record<EstandarWifi, number> = { ht: 7, vht: 9, he: 11, eht: 13 };

/**
 * Subportadoras de datos por ancho. Fuente: IEEE 802.11n (20→52, 40→108), 802.11ac (80→234, 160→468),
 * 802.11ax (RU de 242/484/996/2×996 tonos → 234/468/980/1960 de datos) y 802.11be (4×996 → 3920).
 */
const SUBPORTADORAS_DATOS: Record<EstandarWifi, Record<number, number>> = {
  ht: { 20: 52, 40: 108 },
  vht: { 20: 52, 40: 108, 80: 234, 160: 468 },
  he: { 20: 234, 40: 468, 80: 980, 160: 1960 },
  eht: { 20: 234, 40: 468, 80: 980, 160: 1960, 320: 3920 },
};

/** Duración del símbolo OFDM (µs) sin intervalo de guarda: 3,2 µs en HT/VHT, 12,8 µs en HE/EHT (802.11-2020 y 802.11ax). */
const SIMBOLO_US: Record<EstandarWifi, number> = { ht: 3.2, vht: 3.2, he: 12.8, eht: 12.8 };
/** Intervalo de guarda normal: 0,8 µs (HT/VHT/HE/EHT). El corto de HT/VHT es 0,4 µs. */
const GUARDA_NORMAL_US = 0.8;
const GUARDA_CORTA_US = 0.4;

/**
 * Tasa de capa física en Mbps: Nsd·bits·código·flujos / (símbolo + guarda). Devuelve null si la
 * combinación no existe en el estándar (MCS fuera de rango, ancho no admitido, VHT MCS 9 en 20 MHz con 1–2 flujos).
 * Fuente: fórmula de IEEE 802.11-2020 §19.5 / §21.5 / 802.11ax §27.5. Es tasa NOMINAL, no rendimiento medido.
 */
export function tasaWifiMbps(est: EstandarWifi, mcs: number, anchoMhz: number, flujos = 1, guardaCorta = false): number | null {
  const fila = TABLA_MCS_WIFI[mcs];
  const nsd = SUBPORTADORAS_DATOS[est][anchoMhz];
  if (!fila || !nsd || !Number.isInteger(mcs) || mcs > MCS_MAXIMO_WIFI[est]) return null;
  if (!Number.isInteger(flujos) || flujos < 1 || flujos > 8) return null;
  if (est === "vht" && mcs === 9 && anchoMhz === 20 && flujos !== 3 && flujos !== 6) return null;
  const guarda = guardaCorta && (est === "ht" || est === "vht") ? GUARDA_CORTA_US : GUARDA_NORMAL_US;
  const mbps = (nsd * fila.bitsPorSimbolo * fila.codigo * flujos) / (SIMBOLO_US[est] + guarda);
  return Math.round(mbps * 10) / 10;
}

/**
 * Mayor MCS que EXISTE para ese estándar, ancho y flujos (RADUI1216). El tope del estándar no siempre es válido:
 * VHT MCS 9 no existe en 20 MHz con 1 o 2 flujos (IEEE 802.11ac), y entonces el máximo real es MCS 8.
 * Devuelve null si ninguna combinación existe (ancho no admitido por el estándar).
 */
export function mcsMaximoValido(est: EstandarWifi, anchoMhz: number, flujos = 1): number | null {
  for (let m = MCS_MAXIMO_WIFI[est]; m >= 0; m--) if (tasaWifiMbps(est, m, anchoMhz, flujos) !== null) return m;
  return null;
}

/** Estándar más moderno que cabe en una banda Wi-Fi. Fuente: 802.11n 2,4/5 GHz, 802.11ac 5 GHz, 802.11ax 2,4/5/6, 802.11be 2,4/5/6. */
export const ESTANDARES_POR_BANDA: Record<"2g4" | "5g" | "6g", readonly EstandarWifi[]> = {
  "2g4": ["ht", "he", "eht"],
  "5g": ["ht", "vht", "he", "eht"],
  "6g": ["he", "eht"],
};

/** Anchos de canal admitidos por banda (MHz). Fuente: 802.11n 20/40; 802.11ac 5 GHz hasta 160; 802.11ax 6 GHz hasta 160; 802.11be 6 GHz hasta 320. */
export const ANCHOS_WIFI_MHZ: Record<"2g4" | "5g" | "6g", readonly number[]> = {
  "2g4": [20, 40],
  "5g": [20, 40, 80, 160],
  "6g": [20, 40, 80, 160, 320],
};

/* ── Wi-Fi: bloques de canales unidos (channel bonding) ──────────────────────── */

/** Canales de 20 MHz de 5 GHz (tabla de IEEE 802.11 anexo E): 36–64, 100–144, 149–177. */
const CANALES_5G_20: readonly number[] = [
  36, 40, 44, 48, 52, 56, 60, 64, 100, 104, 108, 112, 116, 120, 124, 128, 132, 136, 140, 144, 149, 153, 157, 161, 165, 169, 173, 177,
];
/** Los bloques de 160 MHz de 5 GHz: 36–64 y 100–128 (802.11 anexo E). */
const BLOQUES_5G_160: readonly (readonly number[])[] = [
  [36, 40, 44, 48, 52, 56, 60, 64],
  [100, 104, 108, 112, 116, 120, 124, 128],
];

/**
 * Canales de 20 MHz que ocupa un canal primario con un ancho dado, o null si ese ancho no cabe ahí.
 * 5 GHz: grupos alineados de 2, 4 u 8 canales (anexo E de IEEE 802.11). 6 GHz: bloques alineados desde el canal 1
 * (802.11ax §27.3.23). 2,4 GHz: 40 MHz = primario + el de 4 números más arriba (o más abajo en el borde).
 */
export function canalesDelBloque(banda: "2g4" | "5g" | "6g", canalPrimario: number, anchoMhz: number): number[] | null {
  if (!Number.isInteger(canalPrimario) || !ANCHOS_WIFI_MHZ[banda].includes(anchoMhz)) return null;
  const n = anchoMhz / 20;
  if (banda === "2g4") {
    if (canalPrimario < 1 || canalPrimario > 14) return null;
    if (n === 1) return [canalPrimario];
    if (canalPrimario === 14) return null; // el 14 solo admite 20 MHz DSSS (Japón)
    return canalPrimario + 4 <= 13 ? [canalPrimario, canalPrimario + 4] : [canalPrimario - 4, canalPrimario];
  }
  if (banda === "5g") {
    if (!CANALES_5G_20.includes(canalPrimario)) return null;
    if (n === 1) return [canalPrimario];
    if (n === 8) return BLOQUES_5G_160.find((b) => b.includes(canalPrimario))?.slice() ?? null;
    const idx = CANALES_5G_20.indexOf(canalPrimario);
    // Cada tramo contiguo (36–64, 100–144, 149–177) se agrupa en bloques alineados desde su inicio.
    const inicioTramo = [36, 100, 149].filter((t) => t <= canalPrimario).pop() as number;
    const idxTramo = idx - CANALES_5G_20.indexOf(inicioTramo);
    const base = idx - (idxTramo % n);
    const bloque = CANALES_5G_20.slice(base, base + n);
    const contiguo = bloque.length === n && bloque.every((c, i) => c === bloque[0] + 4 * i);
    return contiguo && bloque.every((c) => c >= inicioTramo) ? bloque : null;
  }
  // 6 GHz: canales 1, 5, 9… 233
  if (canalPrimario < 1 || canalPrimario > 233 || (canalPrimario - 1) % 4 !== 0) return null;
  const k = (canalPrimario - 1) / 4;
  const base = k - (k % n);
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    const c = 1 + 4 * (base + i);
    if (c > 233) return null;
    out.push(c);
  }
  return out;
}

/* ── Bluetooth de bajo consumo ───────────────────────────────────────────────── */

/** Capas físicas BLE 5. Fuente: Bluetooth Core Specification 5.0, vol. 6 parte A (LE 1M, LE 2M, LE Coded S=2 y S=8). */
export const PHY_BLE: readonly ModulacionRadio[] = [
  { id: "ble-1m", etiqueta: "LE 1M", familia: "GFSK", kbpsNominal: 1000, fuente: "Bluetooth Core 5.0, vol. 6 parte A: LE 1M, 1 Mbit/s, GFSK." },
  { id: "ble-2m", etiqueta: "LE 2M", familia: "GFSK", kbpsNominal: 2000, fuente: "Bluetooth Core 5.0, vol. 6 parte A: LE 2M, 2 Mbit/s, GFSK." },
  { id: "ble-coded-s2", etiqueta: "LE Coded S=2", familia: "GFSK + FEC", kbpsNominal: 500, fuente: "Bluetooth Core 5.0, vol. 6 parte A: LE Coded S=2, 500 kbit/s." },
  { id: "ble-coded-s8", etiqueta: "LE Coded S=8", familia: "GFSK + FEC", kbpsNominal: 125, fuente: "Bluetooth Core 5.0, vol. 6 parte A: LE Coded S=8, 125 kbit/s (largo alcance)." },
];

/* ── LoRa (CSS) ──────────────────────────────────────────────────────────────── */

/** Anchos de banda de LoRa en kHz. Fuente: Semtech SX1276/77/78/79 (7,8–500 kHz), SX126x y SX128x; los que usa Meshtastic: 31,25–500. */
export const ANCHOS_LORA_KHZ: readonly number[] = [7.8, 10.4, 15.6, 20.8, 31.25, 41.7, 62.5, 125, 250, 500];
/** Factores de dispersión de SX126x y SX128x: 5–12 (SX127x: 6–12). Fuente: hojas de datos de Semtech. */
export const SF_LORA: readonly number[] = [5, 6, 7, 8, 9, 10, 11, 12];
/** Tasa de codificación 4/5…4/8 (CR 1…4). Fuente: Semtech AN1200.22. */
export const CR_LORA: readonly number[] = [5, 6, 7, 8];

/** Bit rate de LoRa en bps: SF · (BW / 2^SF) · 4/CR. Fuente: Semtech SX1276 datasheet §4.1.1.7. */
export function bitrateLoraBps(sf: number, bwKhz: number, cr: number): number {
  if (!(sf >= 5 && sf <= 12) || !(bwKhz > 0) || !(cr >= 5 && cr <= 8)) return 0;
  return (sf * (bwKhz * 1000) / 2 ** sf) * (4 / cr);
}

/** Relación señal/ruido mínima para demodular, por SF (dB). Fuente: Semtech SX1276 datasheet, tabla 13 (SF6 –5 … SF12 –20). */
export const SNR_DEMOD_LORA_DB: Readonly<Record<number, number>> = { 6: -5, 7: -7.5, 8: -10, 9: -12.5, 10: -15, 11: -17.5, 12: -20 };

/** Figura de ruido típica del receptor LoRa (dB). Fuente: Semtech AN1200.22 (se usa 6 dB). */
export const FIGURA_RUIDO_LORA_DB = 6;

/**
 * Sensibilidad teórica (dBm) = –174 + 10·log10(BW) + NF + SNR_min. Fuente: Semtech SX1276 datasheet §3.5.5
 * y AN1200.22. Para SF5 no hay SNR de datasheet común: devuelve null (no se inventa).
 */
export function sensibilidadLoraDbm(sf: number, bwKhz: number, nfDb = FIGURA_RUIDO_LORA_DB): number | null {
  const snr = SNR_DEMOD_LORA_DB[sf];
  if (snr === undefined || !(bwKhz > 0)) return null;
  return Math.round((-174 + 10 * Math.log10(bwKhz * 1000) + nfDb + snr) * 10) / 10;
}

/**
 * Tiempo en el aire (ms) de un paquete LoRa. Fuente: Semtech SX1276 datasheet §4.1.1.6: símbolo = 2^SF/BW;
 * preámbulo (n+4,25) símbolos; carga = 8 + max(ceil((8·PL – 4·SF + 28 + 16·CRC – 20·IH) / (4·(SF – 2·DE)))·CR, 0).
 */
export function tiempoEnAireLoraMs(opts: { sf: number; bwKhz: number; cr: number; bytes: number; preambulo?: number; crc?: boolean; cabeceraImplicita?: boolean }): number {
  const { sf, bwKhz, cr, bytes } = opts;
  if (!(sf >= 5 && sf <= 12) || !(bwKhz > 0) || !(cr >= 5 && cr <= 8) || !(bytes >= 0)) return 0;
  const tSim = 2 ** sf / (bwKhz * 1000); // s
  const de = tSim > 0.016 ? 1 : 0; // optimización de baja tasa (símbolo > 16 ms)
  const ih = opts.cabeceraImplicita ? 1 : 0;
  const crc = opts.crc === false ? 0 : 1;
  const num = 8 * bytes - 4 * sf + 28 + 16 * crc - 20 * ih;
  const simCarga = 8 + Math.max(Math.ceil(num / (4 * (sf - 2 * de))) * cr, 0);
  const tPre = ((opts.preambulo ?? 8) + 4.25) * tSim;
  return Math.round((tPre + simCarga * tSim) * 1e6) / 1e3;
}

/* ── FSK / GFSK (chips sub-GHz) ──────────────────────────────────────────────── */

/** Fuente: Semtech SX1276/77/78/79 datasheet: modos FSK/GFSK/OOK con bit rate de 1,2 a 300 kbps. Meshtastic no lo usa. */
export const FSK_SUBGHZ: ModulacionRadio = {
  id: "fsk-gfsk", etiqueta: "FSK / GFSK", familia: "FSK", kbpsNominal: null,
  fuente: "Semtech SX1276/77/78/79: FSK/GFSK/OOK de 1,2 a 300 kbps.",
};
export const FSK_BITRATE_KBPS = { min: 1.2, max: 300 } as const;

/** Modulación LoRa como entrada de perfil. */
export const MODULACION_LORA: ModulacionRadio = {
  id: "lora-css", etiqueta: "LoRa (CSS)", familia: "CSS", kbpsNominal: null,
  fuente: "Semtech SX127x/SX126x/SX128x: modulación de espectro ensanchado por chirrido (CSS); tasa según SF, BW y CR.",
};

/* ── Radioaficionado (HF / VHF / UHF) ────────────────────────────────────────── */

export const MODOS_HF: readonly ModulacionRadio[] = [
  { id: "psk31", etiqueta: "PSK31", familia: "BPSK", kbpsNominal: 0.03125, fuente: "PSK31 (Moore, G3PLX): BPSK a 31,25 baudios, ancho ≈ 31 Hz." },
  { id: "ft8", etiqueta: "FT8", familia: "8-GFSK", kbpsNominal: null, fuente: "FT8 (K1JT/WSJT-X): 8-GFSK, 6,25 baudios, ancho 50 Hz, ciclos de 15 s con 77 bits de mensaje." },
];
export const MODOS_VHF_UHF: readonly ModulacionRadio[] = [
  { id: "afsk-1200", etiqueta: "AFSK 1200 baudios (AX.25 / APRS)", familia: "AFSK", kbpsNominal: 1.2, fuente: "AX.25 con Bell 202 a 1200 baudios (APRS)." },
  { id: "gfsk-9600", etiqueta: "GFSK 9600 baudios (G3RUH)", familia: "GFSK", kbpsNominal: 9.6, fuente: "FSK de 9600 baudios G3RUH sobre FM de 25 kHz." },
];

/* ── Celular, UWB y NFC ──────────────────────────────────────────────────────── */

/** Fuente: 3GPP TS 36.211 (LTE: QPSK, 16QAM, 64QAM, 256QAM en TS 36.213) y TS 38.211 (NR: hasta 256QAM; 1024QAM en Rel-17 solo opcional). */
export const MODULACIONES_CELULAR: readonly ModulacionRadio[] = ["QPSK", "16-QAM", "64-QAM", "256-QAM"].map((m) => ({
  id: `cel-${m.toLowerCase()}`, etiqueta: m, familia: "OFDM", kbpsNominal: null,
  fuente: "3GPP TS 36.211/36.213 y TS 38.211: modulaciones del canal compartido; la red elige la que usa.",
}));

/** Fuente: IEEE 802.15.4-2011 capa UWB: 110 kbit/s, 851 kbit/s, 6,81 Mbit/s y 27,24 Mbit/s; canales 5 (6489,6 MHz) y 9 (7987,2 MHz) de 499,2 MHz (FiRa). */
export const MODULACIONES_UWB: readonly ModulacionRadio[] = [
  { id: "uwb-bpm-bpsk", etiqueta: "UWB BPM-BPSK", familia: "BPM-BPSK", kbpsNominal: 6810, fuente: "IEEE 802.15.4-2011 UWB: 6,81 Mbit/s nominal (también 110 y 851 kbit/s)." },
];

/** Fuente: ISO/IEC 14443 y NFC Forum: 13,56 MHz; 106, 212 y 424 kbit/s (NFC-A/B/F). */
export const MODULACIONES_NFC: readonly ModulacionRadio[] = [
  { id: "nfc-106", etiqueta: "NFC 106 kbit/s", familia: "ASK", kbpsNominal: 106, fuente: "ISO/IEC 14443-2 y NFC Forum: 106 kbit/s ASK." },
  { id: "nfc-212", etiqueta: "NFC 212 kbit/s", familia: "ASK", kbpsNominal: 212, fuente: "NFC Forum NFC-F: 212 kbit/s." },
  { id: "nfc-424", etiqueta: "NFC 424 kbit/s", familia: "ASK", kbpsNominal: 424, fuente: "NFC Forum NFC-F: 424 kbit/s." },
];

/** Modulaciones Wi-Fi como entradas de perfil (una por estándar). */
export function modulacionesWifi(banda: "2g4" | "5g" | "6g"): ModulacionRadio[] {
  const nombre: Record<EstandarWifi, string> = { ht: "802.11n (HT)", vht: "802.11ac (VHT)", he: "802.11ax (HE)", eht: "802.11be (EHT)" };
  return ESTANDARES_POR_BANDA[banda].map((est) => ({
    id: `wifi-${est}`, etiqueta: nombre[est], familia: "OFDM", kbpsNominal: null,
    fuente: "IEEE 802.11-2020, 802.11ax-2021 y 802.11be: OFDM con MCS 0 a " + MCS_MAXIMO_WIFI[est] + " por flujo espacial.",
  }));
}
