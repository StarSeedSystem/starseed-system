/**
 * meshtastic — presets del módem, ranuras, roles y exportación de ajustes (RAD1216).
 * ═══════════════════════════════════════════════════════════════════════════════
 * Fuentes: documentación oficial de Meshtastic (meshtastic.org/docs/configuration/radio/lora, /channels, /device),
 * protobufs `config.proto` (LoRaConfig, DeviceConfig.Role) y firmware `RadioInterface.cpp`.
 * Las regiones salen de `REGION_BANDS` (mesh/antennas.ts); los kbps se comprueban contra `PRESET_SPECS`.
 * Módulo PURO.
 */

import { REGION_BANDS } from "@/ai/astraura/mesh/antennas";
import { bitrateLoraBps, sensibilidadLoraDbm } from "./modulaciones";
import { canalesLora } from "./perfiles-antena";

export interface PresetMeshtastic {
  /** Clave del protobuf (`modem_preset`). */
  clave: string;
  /** Nombre de canal por defecto que usa el firmware para el hash de la ranura. */
  nombreCanal: string;
  bwKhz: number;
  sf: number;
  /** Denominador de la tasa de codificación (5 = 4/5 … 8 = 4/8). */
  cr: number;
}

/** Fuente: meshtastic.org/docs/configuration/radio/lora (tabla «Modem Presets») y `modemPresetToParams` del firmware. */
export const PRESETS_MESHTASTIC: readonly PresetMeshtastic[] = [
  { clave: "SHORT_TURBO", nombreCanal: "ShortTurbo", bwKhz: 500, sf: 7, cr: 5 },
  { clave: "SHORT_FAST", nombreCanal: "ShortFast", bwKhz: 250, sf: 7, cr: 5 },
  { clave: "SHORT_SLOW", nombreCanal: "ShortSlow", bwKhz: 250, sf: 8, cr: 5 },
  { clave: "MEDIUM_FAST", nombreCanal: "MediumFast", bwKhz: 250, sf: 9, cr: 5 },
  { clave: "MEDIUM_SLOW", nombreCanal: "MediumSlow", bwKhz: 250, sf: 10, cr: 5 },
  { clave: "LONG_FAST", nombreCanal: "LongFast", bwKhz: 250, sf: 11, cr: 5 },
  { clave: "LONG_MODERATE", nombreCanal: "LongMod", bwKhz: 125, sf: 11, cr: 8 },
  { clave: "LONG_SLOW", nombreCanal: "LongSlow", bwKhz: 125, sf: 12, cr: 8 },
  { clave: "LONG_TURBO", nombreCanal: "LongTurbo", bwKhz: 500, sf: 11, cr: 8 },
];

export const PRESET_MESHTASTIC_DEFECTO = "LONG_FAST";

export function presetMeshtastic(clave: string): PresetMeshtastic | null {
  return PRESETS_MESHTASTIC.find((p) => p.clave === clave) ?? null;
}

/** Tasa nominal del preset en bps. */
export function bitratePreset(p: PresetMeshtastic): number {
  return bitrateLoraBps(p.sf, p.bwKhz, p.cr);
}

/** Sensibilidad teórica del preset (dBm), con la fórmula de Semtech. */
export function sensibilidadPreset(p: PresetMeshtastic): number | null {
  return sensibilidadLoraDbm(p.sf, p.bwKhz);
}

/** Roles de nodo. Fuente: `Config.DeviceConfig.Role` de los protobufs de Meshtastic. */
export const ROLES_NODO_MESHTASTIC = [
  "CLIENT", "CLIENT_MUTE", "CLIENT_HIDDEN", "CLIENT_BASE", "ROUTER", "ROUTER_LATE", "REPEATER",
  "TRACKER", "SENSOR", "TAK", "TAK_TRACKER", "LOST_AND_FOUND",
] as const;
export type RolNodoMeshtastic = (typeof ROLES_NODO_MESHTASTIC)[number];

/** Saltos: por defecto 3, máximo 7. Fuente: documentación de Meshtastic (hop_limit 0–7, por defecto 3). */
export const SALTOS_MESHTASTIC = { min: 0, defecto: 3, max: 7 } as const;

/** Un nodo de Meshtastic admite hasta 8 canales (índices 0–7). Fuente: documentación de canales. */
export const MAX_CANALES_MESHTASTIC = 8;

/** Largo de PSK permitido: 0 (sin cifrar), 1 (clave por defecto), 16 (AES-128) o 32 bytes (AES-256). Fuente: docs de canales. */
export const LARGOS_PSK_MESHTASTIC: readonly number[] = [0, 1, 16, 32];

/** Hash djb2 del nombre de canal; el firmware lo usa para elegir la ranura. Fuente: `hash()` de `RadioInterface.cpp`. */
export function hashNombreCanal(nombre: string): number {
  let h = 5381;
  for (const b of new TextEncoder().encode(nombre)) h = (((h << 5) + h) + b) >>> 0;
  return h >>> 0;
}

/**
 * Ranura (0-indexada) y frecuencia que el firmware elige. `ranuraManual` empieza en 1 (como el ajuste `channel_num`;
 * 0 = automático por hash). Devuelve null si la región no existe o el ancho no cabe.
 */
export function ranuraMeshtastic(opts: { region: string; bwKhz: number; nombreCanal: string; ranuraManual?: number }):
  { ranura: number; totalRanuras: number; frecuenciaKhz: number } | null {
  const todas = canalesLora(opts.region, opts.bwKhz);
  if (todas.length === 0) return null;
  const n = todas.length;
  const man = opts.ranuraManual ?? 0;
  const ranura = man >= 1 ? man - 1 : hashNombreCanal(opts.nombreCanal) % n;
  if (ranura >= n) return null;
  return { ranura, totalRanuras: n, frecuenciaKhz: todas[ranura].frecuenciaKhz };
}

export interface CanalMeshtastic {
  indice: number;
  rol: "PRIMARY" | "SECONDARY" | "DISABLED";
  nombre: string;
  /** Largo de la PSK en bytes (el valor de la PSK nunca viaja en esta estructura). */
  largoPsk: number;
  uplink?: boolean;
  downlink?: boolean;
}

export interface ConfigLoraMeshtastic {
  region: string;
  /** Si es false se usan bw/sf/cr manuales. */
  usarPreset: boolean;
  preset?: string;
  bwKhz?: number;
  sf?: number;
  cr?: number;
  saltos?: number;
  /** dBm; 0 = el máximo de la región. */
  potenciaDbm?: number;
  ranura?: number;
  rol?: RolNodoMeshtastic;
  txActivo?: boolean;
  canales?: CanalMeshtastic[];
}

export interface ExportMeshtastic {
  ok: boolean;
  /** Claves de `lora.*` y `device.*` con su valor, tal como las acepta `meshtastic --set`. */
  ajustes: Record<string, string | number | boolean>;
  /** Una línea de CLI por ajuste y por canal (la PSK se pide aparte, nunca se escribe aquí). */
  comandosCli: string[];
  frecuenciaKhz: number | null;
  avisos: string[];
  errores: string[];
}

/** Valida y exporta una configuración LoRa de Meshtastic. Nunca lanza. */
export function exportarMeshtastic(c: ConfigLoraMeshtastic): ExportMeshtastic {
  const errores: string[] = [];
  const avisos: string[] = [];
  const ajustes: Record<string, string | number | boolean> = {};
  const reg = REGION_BANDS[c.region];
  if (!reg || c.region === "UNSET") errores.push(`Región «${c.region}» desconocida: elige una de las regiones de Meshtastic.`);

  let bw = c.bwKhz ?? 0;
  let nombreCanal = "LongFast";
  if (c.usarPreset) {
    const p = presetMeshtastic(c.preset ?? PRESET_MESHTASTIC_DEFECTO);
    if (!p) errores.push(`Preset «${c.preset}» no existe en Meshtastic.`);
    else {
      bw = p.bwKhz;
      nombreCanal = p.nombreCanal;
      ajustes["lora.use_preset"] = true;
      ajustes["lora.modem_preset"] = p.clave;
    }
  } else {
    const { sf, cr } = c;
    if (!(bw >= 7.8 && bw <= 500)) errores.push("Ancho de banda manual: de 7,8 a 500 kHz.");
    if (!sf || sf < 5 || sf > 12) errores.push("Factor de dispersión manual: de 5 a 12.");
    if (!cr || cr < 5 || cr > 8) errores.push("Tasa de codificación manual: de 5 a 8 (4/5 a 4/8).");
    ajustes["lora.use_preset"] = false;
    ajustes["lora.bandwidth"] = bw;
    if (sf) ajustes["lora.spread_factor"] = sf;
    if (cr) ajustes["lora.coding_rate"] = cr;
    nombreCanal = "Custom";
  }

  ajustes["lora.region"] = c.region;
  const saltos = c.saltos ?? SALTOS_MESHTASTIC.defecto;
  if (!Number.isInteger(saltos) || saltos < SALTOS_MESHTASTIC.min || saltos > SALTOS_MESHTASTIC.max) {
    errores.push(`Saltos: de ${SALTOS_MESHTASTIC.min} a ${SALTOS_MESHTASTIC.max}.`);
  } else {
    ajustes["lora.hop_limit"] = saltos;
    if (saltos > SALTOS_MESHTASTIC.defecto) avisos.push("Más de 3 saltos satura la malla: Meshtastic recomienda dejar 3.");
  }
  const pot = c.potenciaDbm ?? 0;
  if (reg && pot > reg.powerDbm) errores.push(`Potencia ${pot} dBm supera el tope de ${c.region} (${reg.powerDbm} dBm).`);
  ajustes["lora.tx_power"] = Math.max(0, pot);
  if (c.txActivo !== undefined) ajustes["lora.tx_enabled"] = c.txActivo;
  if (c.rol) {
    if (!ROLES_NODO_MESHTASTIC.includes(c.rol)) errores.push(`Rol «${c.rol}» no existe en Meshtastic.`);
    else ajustes["device.role"] = c.rol;
  }
  if (reg && reg.dutyPct < 100) avisos.push(`${c.region} tiene ciclo de trabajo legal del ${reg.dutyPct} %: el firmware lo respeta.`);

  let frecuenciaKhz: number | null = null;
  if (reg && bw > 0 && errores.length === 0) {
    const r = ranuraMeshtastic({ region: c.region, bwKhz: bw, nombreCanal, ranuraManual: c.ranura });
    if (!r) errores.push("La ranura pedida no cabe en la región con ese ancho de banda.");
    else {
      frecuenciaKhz = r.frecuenciaKhz;
      ajustes["lora.channel_num"] = c.ranura && c.ranura >= 1 ? c.ranura : r.ranura + 1;
    }
  }

  const canales = c.canales ?? [];
  if (canales.length > MAX_CANALES_MESHTASTIC) avisos.push(`Meshtastic admite ${MAX_CANALES_MESHTASTIC} canales: se exportan los primeros ${MAX_CANALES_MESHTASTIC}; StarSeed guarda todos.`);
  const cli: string[] = Object.entries(ajustes).map(([k, v]) => `meshtastic --set ${k} ${v}`);
  canales.slice(0, MAX_CANALES_MESHTASTIC).forEach((ch, i) => {
    if (ch.indice !== i) avisos.push(`Canal «${ch.nombre}»: se coloca en el índice ${i}.`);
    if (!LARGOS_PSK_MESHTASTIC.includes(ch.largoPsk)) errores.push(`Canal «${ch.nombre}»: la PSK mide 0, 1, 16 o 32 bytes.`);
    if (ch.nombre.length > 11) errores.push(`Canal «${ch.nombre}»: el nombre admite hasta 11 caracteres.`);
    cli.push(`meshtastic --ch-index ${i} --ch-set name ${ch.nombre}${i > 0 ? ` --ch-set role ${ch.rol}` : ""}`);
    if (ch.largoPsk > 1) cli.push(`# canal ${i}: la PSK de ${ch.largoPsk} bytes se pone a mano con --ch-set psk (no se guarda aquí)`);
  });
  return { ok: errores.length === 0, ajustes, comandosCli: cli, frecuenciaKhz, avisos, errores };
}
