/**
 * perfiles-antena — perfil de radio por clase de antena y región (RAD1216).
 * ═══════════════════════════════════════════════════════════════════════════════
 * Reutiliza (no copia) las tablas del repo: `PERFILES_WIFI` y `BANDAS_RADIOAFICIONADO` (camr/regulacion),
 * `REGION_BANDS` (mesh/antennas) y `BANDAS_CONOCIDAS` (senales/espectro/bandas, celular 3GPP).
 * Lo que no tiene fuente fiable queda FUERA (p. ej. satélite: sin canales ni modulaciones).
 * Módulo PURO.
 */

import { REGION_BANDS } from "@/ai/astraura/mesh/antennas";
import { BANDAS_RADIOAFICIONADO, PERFILES_WIFI, permiteCifrado } from "@/ai/astraura/mesh/camr/regulacion";
import { BANDAS_CONOCIDAS } from "@/lib/senales/espectro/bandas";
import {
  ANCHOS_LORA_KHZ, ANCHOS_WIFI_MHZ, FSK_SUBGHZ, MODOS_HF, MODOS_VHF_UHF, MODULACIONES_CELULAR, MODULACIONES_NFC,
  MODULACIONES_UWB, MODULACION_LORA, PHY_BLE, canalesDelBloque, modulacionesWifi,
} from "./modulaciones";
import type { CanalRadio, ClaseAntena, ModulacionRadio, UsoDato } from "./tipos";
import { USOS_DATO } from "./tipos";

export interface PerfilAntena {
  clase: ClaseAntena;
  region: string;
  /** false si la región no está en las tablas: entonces `canales` queda vacío (no se inventa). */
  regionReconocida: boolean;
  /** Canales para el ancho por defecto del perfil (para LoRa, ver `canalesLora`). */
  canales: CanalRadio[];
  /** Anchos de banda posibles (kHz). */
  anchosKhz: number[];
  modulaciones: ModulacionRadio[];
  /** Potencia máxima legal (dBm) o PIRE; null si no hay fuente. */
  potenciaMaxDbm: number | null;
  /** Ciclo de trabajo legal (%): 100 = sin tope de ciclo; null si no aplica. */
  dutyPct: number | null;
  cifradoPermitido: boolean;
  requiereIndicativo: boolean;
  /** true si StarSeed puede fijar los parámetros de radio (el celular, UWB y NFC no). */
  controlable: boolean;
  /** Usos con los que esta clase puede servir en principio (la aptitud real depende de la tasa). */
  usosPosibles: UsoDato[];
  fuente: string;
  avisos: string[];
}

/** Región Wi-Fi (EU/US/JP) a partir de una región LoRa o de un nombre de región Wi-Fi. */
export function regionWifiDe(region: string): "EU" | "US" | "JP" | null {
  const r = region.trim().toUpperCase();
  if (r === "EU" || r.startsWith("EU_")) return "EU";
  if (r === "US") return "US";
  if (r === "JP") return "JP";
  return null;
}

/** Región LoRa conocida (clave de REGION_BANDS) o null. */
export function regionLoraDe(region: string): string | null {
  const r = region.trim().toUpperCase();
  return r in REGION_BANDS && r !== "UNSET" ? r : null;
}

const TODOS: UsoDato[] = [...USOS_DATO];

function wifiCanales(banda: "2g4" | "5g" | "6g", reg: "EU" | "US" | "JP"): CanalRadio[] {
  const p = PERFILES_WIFI[reg];
  const lista = banda === "2g4" ? p.g24 : banda === "5g" ? p.g5 : p.g6;
  return lista.map((c) => ({
    id: `wifi${banda}-${c.canal}`, numero: c.canal, frecuenciaKhz: Math.round(c.frecMhz * 1000), anchoKhz: 20000,
    potenciaMaxDbm: c.pireDbm, ...(banda === "5g" && c.canal >= 52 && c.canal <= 144 ? { dfs: true } : {}),
  }));
}

/**
 * Canales Meshtastic (ranuras) de una región LoRa para un ancho dado. Fuente: firmware Meshtastic,
 * `RadioInterface::applyModemConfig`: numCanales = ⌊(fin – inicio) / BW⌋ y frecuencia = inicio + BW/2 + ranura·BW.
 */
export function canalesLora(regionLora: string, anchoKhz: number): CanalRadio[] {
  const r = REGION_BANDS[regionLora];
  if (!r || regionLora === "UNSET" || !(anchoKhz > 0)) return [];
  const num = Math.floor(((r.freqEndMhz - r.freqStartMhz) * 1000) / anchoKhz + 1e-9);
  const out: CanalRadio[] = [];
  for (let i = 0; i < num; i++) {
    out.push({
      id: `lora-${regionLora}-${anchoKhz}-slot${i}`, numero: i,
      frecuenciaKhz: Math.round(r.freqStartMhz * 1000 + anchoKhz / 2 + i * anchoKhz), anchoKhz, potenciaMaxDbm: r.powerDbm,
    });
  }
  return out;
}

function perfilWifi(clase: "wifi-2g4" | "wifi-5g" | "wifi-6g", region: string): PerfilAntena {
  const banda = clase === "wifi-2g4" ? "2g4" : clase === "wifi-5g" ? "5g" : "6g";
  const reg = regionWifiDe(region);
  const avisos: string[] = [];
  if (!reg) avisos.push(`Región Wi-Fi «${region}» sin tabla: no hay canales (no se inventan). Usa EU, US o JP.`);
  const canales = reg ? wifiCanales(banda, reg) : [];
  const pot = canales.length ? Math.max(...canales.map((c) => c.potenciaMaxDbm ?? 0)) : null;
  return {
    clase, region, regionReconocida: !!reg, canales,
    anchosKhz: ANCHOS_WIFI_MHZ[banda].map((m) => m * 1000), modulaciones: modulacionesWifi(banda),
    potenciaMaxDbm: pot, dutyPct: null, cifradoPermitido: true, requiereIndicativo: false, controlable: true, usosPosibles: TODOS,
    fuente: "IEEE 802.11 (canales y anchos) y tabla de PIRE por región de camr/regulacion.ts.", avisos,
  };
}

function perfilLora(clase: "lora-subghz" | "lora-2g4", region: string): PerfilAntena {
  const avisos: string[] = [];
  const clave = clase === "lora-2g4" ? "LORA_24" : regionLoraDe(region);
  const reg = clave ? REGION_BANDS[clave] : undefined;
  if (!reg) avisos.push(`Región LoRa «${region}» desconocida: sin canales ni potencia (no se inventan).`);
  const anchos = clase === "lora-2g4" ? [203.125, 406.25, 812.5, 1625] : ANCHOS_LORA_KHZ.filter((a) => a >= 125);
  return {
    clase, region: clave ?? region, regionReconocida: !!reg,
    canales: clave ? canalesLora(clave, clase === "lora-2g4" ? 812.5 : 250) : [],
    anchosKhz: anchos, modulaciones: clase === "lora-2g4" ? [MODULACION_LORA] : [MODULACION_LORA, FSK_SUBGHZ],
    potenciaMaxDbm: reg?.powerDbm ?? null, dutyPct: reg?.dutyPct ?? null, cifradoPermitido: true, requiereIndicativo: false,
    controlable: true, usosPosibles: TODOS,
    fuente: reg
      ? `Regiones del firmware de Meshtastic (antennas.ts, ${clave}); anchos de Semtech SX127x/SX126x/SX128x.`
      : "Sin región reconocida.",
    avisos,
  };
}

function perfilHam(clase: "hf" | "vhf" | "uhf"): PerfilAntena {
  const gama = clase.toUpperCase();
  const bandas = Object.values(BANDAS_RADIOAFICIONADO).filter((b) => b.gama === gama);
  const canales: CanalRadio[] = bandas.map((b) => ({
    id: b.key, numero: null, frecuenciaKhz: Math.round(((b.freqStartMhz + b.freqEndMhz) / 2) * 1000),
    anchoKhz: Math.round((b.freqEndMhz - b.freqStartMhz) * 1000), potenciaMaxDbm: b.potenciaDbm,
  }));
  return {
    clase, region: "IARU-R1", regionReconocida: true, canales,
    anchosKhz: clase === "hf" ? [0.05, 0.5, 2.7] : [12.5, 25], modulaciones: clase === "hf" ? [...MODOS_HF] : [...MODOS_VHF_UHF],
    potenciaMaxDbm: bandas.length ? Math.max(...bandas.map((b) => b.potenciaDbm)) : null, dutyPct: null,
    cifradoPermitido: bandas.every((b) => permiteCifrado(b.key)), requiereIndicativo: true, controlable: true,
    usosPosibles: ["mensajes", "balizas", ...(clase === "hf" ? [] : (["sincronia"] as UsoDato[]))],
    fuente: "Plan de bandas de referencia de camr/regulacion.ts (CEPT/IARU-R1). En radioaficionado el cifrado del contenido está prohibido: solo se firma.",
    avisos: ["Exige indicativo del operador; el contenido no puede ir cifrado."],
  };
}

function perfilCelular(): PerfilAntena {
  const bandas = Object.values(BANDAS_CONOCIDAS).filter((b) => b.medio === "celular");
  return {
    clase: "celular", region: "global", regionReconocida: true,
    canales: bandas.map((b) => ({
      id: b.id, numero: null, frecuenciaKhz: b.centroKhz, anchoKhz: Math.max(...b.anchosTipicosKhz), potenciaMaxDbm: 23,
    })),
    anchosKhz: [...new Set(bandas.flatMap((b) => b.anchosTipicosKhz))].sort((a, b) => a - b),
    modulaciones: [...MODULACIONES_CELULAR],
    potenciaMaxDbm: 23, // 3GPP TS 36.101 §6.2.2: clase de potencia 3 de equipo de usuario = 23 dBm
    dutyPct: null, cifradoPermitido: true, requiereIndicativo: false, controlable: false, usosPosibles: TODOS,
    fuente: "3GPP TS 36.101/38.101 (bandas y anchos, vía bandas.ts); clase de potencia 3 = 23 dBm.",
    avisos: ["La antena celular no se controla desde StarSeed: el operador y la red eligen canal y modulación. Solo se lee."],
  };
}

function perfilUwb(): PerfilAntena {
  return {
    clase: "uwb", region: "global", regionReconocida: true,
    canales: [
      { id: "uwb-5", numero: 5, frecuenciaKhz: 6489600, anchoKhz: 499200, potenciaMaxDbm: null },
      { id: "uwb-9", numero: 9, frecuenciaKhz: 7987200, anchoKhz: 499200, potenciaMaxDbm: null },
    ],
    anchosKhz: [499200], modulaciones: [...MODULACIONES_UWB], potenciaMaxDbm: null, dutyPct: null,
    cifradoPermitido: true, requiereIndicativo: false, controlable: false, usosPosibles: ["balizas", "sincronia"],
    fuente: "IEEE 802.15.4-2011/2020 capa UWB y FiRa: canales 5 y 9 de 499,2 MHz.",
    avisos: ["UWB sirve para distancia y balizas, no como enlace de datos general. La potencia depende de cada país y no se da aquí."],
  };
}

function perfilNfc(): PerfilAntena {
  return {
    clase: "nfc", region: "global", regionReconocida: true,
    canales: [{ id: "nfc-13_56", numero: null, frecuenciaKhz: 13560, anchoKhz: 14, potenciaMaxDbm: null }],
    anchosKhz: [14], modulaciones: [...MODULACIONES_NFC], potenciaMaxDbm: null, dutyPct: null,
    cifradoPermitido: true, requiereIndicativo: false, controlable: false, usosPosibles: ["sincronia", "balizas"],
    fuente: "ISO/IEC 14443 y NFC Forum: portadora de 13,56 MHz.",
    avisos: ["NFC solo sirve para emparejar y mensajes mínimos a pocos centímetros."],
  };
}

/**
 * Perfil de una clase de antena en una región. `region` acepta una clave LoRa (EU_868, US…) o EU/US/JP para Wi-Fi.
 * Nunca lanza: una región o clase sin datos devuelve el perfil vacío con su aviso.
 */
export function perfilAntena(clase: ClaseAntena, region: string): PerfilAntena {
  switch (clase) {
    case "wifi-2g4": case "wifi-5g": case "wifi-6g": return perfilWifi(clase, region);
    case "lora-subghz": case "lora-2g4": return perfilLora(clase, region);
    case "hf": case "vhf": case "uhf": return perfilHam(clase);
    case "celular": return perfilCelular();
    case "uwb": return perfilUwb();
    case "nfc": return perfilNfc();
    case "ble":
      return {
        clase, region: "global", regionReconocida: true,
        // Fuente: Bluetooth Core 5.0 vol. 6 parte B: 40 canales de 2 MHz, centros 2402 + 2k MHz (k = 0…39 en el orden de frecuencia).
        canales: Array.from({ length: 40 }, (_, k) => ({
          id: `ble-f${k}`, numero: k, frecuenciaKhz: 2402000 + 2000 * k, anchoKhz: 2000, potenciaMaxDbm: 20,
        })),
        anchosKhz: [2000], modulaciones: [...PHY_BLE], potenciaMaxDbm: 20, dutyPct: null, cifradoPermitido: true,
        requiereIndicativo: false, controlable: true, usosPosibles: TODOS,
        fuente: "Bluetooth Core 5.0: 40 canales de 2 MHz; clase de potencia 1 de LE = +20 dBm.",
        avisos: [],
      };
    case "satelite":
    default:
      return {
        clase, region, regionReconocida: false, canales: [], anchosKhz: [], modulaciones: [], potenciaMaxDbm: null, dutyPct: null,
        cifradoPermitido: true, requiereIndicativo: false, controlable: false, usosPosibles: [],
        fuente: "Sin fuente fiable de canales ni modulaciones: queda fuera.",
        avisos: ["Satélite: sin datos fiables, el módulo no inventa canales."],
      };
  }
}

/**
 * Canales válidos de una clase en una región, opcionalmente para un ancho. Wi-Fi: solo los que admiten ese ancho
 * (bloques de canales unidos completos y todos legales). LoRa: las ranuras para ese ancho.
 */
export function canalesValidos(clase: ClaseAntena, region: string, anchoKhz?: number): CanalRadio[] {
  const p = perfilAntena(clase, region);
  if (clase === "lora-subghz" || clase === "lora-2g4") {
    const clave = clase === "lora-2g4" ? "LORA_24" : regionLoraDe(region);
    return clave && anchoKhz ? canalesLora(clave, anchoKhz) : p.canales;
  }
  if ((clase === "wifi-2g4" || clase === "wifi-5g" || clase === "wifi-6g") && anchoKhz) {
    const banda = clase === "wifi-2g4" ? "2g4" : clase === "wifi-5g" ? "5g" : "6g";
    const legales = new Set(p.canales.map((c) => c.numero));
    return p.canales.filter((c) => {
      const bloque = canalesDelBloque(banda, c.numero as number, anchoKhz / 1000);
      return !!bloque && bloque.every((n) => legales.has(n));
    });
  }
  return p.canales;
}

/** Clase de antena a partir de la banda o el tipo que ya modela el código (TelecomAntennaKind o el id del espectrómetro). */
export function claseDeAntenaExistente(tipo: string, banda?: string): ClaseAntena | null {
  switch (tipo) {
    case "lora": case "lora-gateway": return banda && /2[.,]?4/.test(banda) ? "lora-2g4" : "lora-subghz";
    case "ble": case "bluetooth": return "ble";
    case "cell-tower": case "celular": return "celular";
    case "satellite": return "satelite";
    case "wifi-ap": case "wisp-ap": case "wifi":
      return banda && /6/.test(banda) && !/2[.,]?4/.test(banda) ? "wifi-6g" : banda && /5/.test(banda) && !/2[.,]?4/.test(banda) ? "wifi-5g" : "wifi-2g4";
    default: return null;
  }
}
