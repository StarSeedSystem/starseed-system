/**
 * modelo-starseed — modelo ÚNICO de radios de StarSeed que combina Meshtastic y Reticulum (RAD1216).
 * ═══════════════════════════════════════════════════════════════════════════════
 * Una sola configuración por neurona describe todas las antenas (sin tope de antenas ni de canales). De ella salen:
 *   · los ajustes de Meshtastic (`--set lora.*`, canales: capa pública = canal por defecto, privada = canal con PSK de 32 bytes);
 *   · la sección de interfaces de Reticulum (RNodeInterface por antena LoRa; capa privada = IFAC con nombre y frase de red);
 *   · el radio Wi-Fi en NetJSON y la troncal UCI que ya entiende `uciMalla`.
 * «Automático» es el defecto: `resolverConfig` pasa las lecturas por el detector y rellena lo que no se fijó a mano.
 * Módulo PURO.
 */

import type { NetJsonRadio } from "@/lib/network/netjson";
import type { TroncalUci } from "@/lib/network/routers-malla/uci-malla";
import { REGION_BANDS } from "@/ai/astraura/mesh/antennas";
import { detectarYElegir, type AjusteManual, type AntenaDetector, type CapacidadesAntena, type EleccionAntena, type ResultadoDetector } from "./detector";
import {
  exportarMeshtastic, type CanalMeshtastic, type ExportMeshtastic, type RolNodoMeshtastic, presetMeshtastic,
} from "./meshtastic";
import { exportarReticulum, type ExportReticulum, type InterfazReticulum, type ModoInterfazRns } from "./reticulum";
import type { CapaMalla, ClaseAntena, LecturaEspectro, MedidaEnlace, UsoDato } from "./tipos";
import { CLASES_ANTENA } from "./tipos";
import { regionLoraDe, regionWifiDe } from "./perfiles-antena";

export type PilaRadio = "starseed" | "meshtastic" | "reticulum";

export interface OpcionesMeshtasticAntena {
  rol?: RolNodoMeshtastic;
  saltos?: number;
  txActivo?: boolean;
  /** Si se da, sustituye a los canales que salen de las capas. */
  canales?: CanalMeshtastic[];
}

export interface OpcionesReticulumAntena {
  nombreInterfaz?: string;
  modo?: ModoInterfazRns;
  /** Puerto serie del RNode (obligatorio para exportar). */
  puerto?: string;
  redNombre?: string;
  redFrase?: string;
  ifacBits?: number;
  topeAnunciosPct?: number;
  anuncioTasaObjetivoSeg?: number;
  anuncioTasaGraciaN?: number;
  anuncioTasaPenalSeg?: number;
  limiteAireLargoPct?: number;
  limiteAireCortoPct?: number;
}

export interface ConfigAntenaStarSeed {
  id: string;
  clase: ClaseAntena;
  etiqueta: string;
  /** Región propia de la antena; si falta, la de la neurona. */
  region?: string;
  /** true (defecto): el detector decide; false: solo vale lo fijado a mano. */
  automatico?: boolean;
  /** En LoRa, qué pila la maneja. Un mismo radio no puede ir con las dos a la vez. */
  pila?: PilaRadio;
  usos?: UsoDato[];
  capas?: CapaMalla[];
  capacidades?: CapacidadesAntena;
  manual?: AjusteManual;
  enlace?: MedidaEnlace | null;
  potenciaActualDbm?: number;
  meshtastic?: OpcionesMeshtasticAntena;
  reticulum?: OpcionesReticulumAntena;
}

export interface ConfigRadioStarSeed {
  version: 1;
  neuronaId: string;
  /** true (defecto): se recalcula solo con cada lectura. */
  automatico: boolean;
  regionLora: string;
  regionWifi: "EU" | "US" | "JP";
  /** País ISO-3166 alpha-2 (MX, US, ES, JP…). Sin país: EU por defecto. */
  country?: string;
  indicativo?: string | null;
  antenas: ConfigAntenaStarSeed[];
  /** Interfaces de Reticulum que no son de radio (AutoInterface, TCP, I2P…). */
  interfacesReticulum?: InterfazReticulum[];
  habilitarTransporteReticulum?: boolean;
}

export function configPorDefecto(
  neuronaId: string,
  regionLora: string,
  regionWifi: "EU" | "US" | "JP",
  country?: string,
): ConfigRadioStarSeed {
  return { version: 1, neuronaId, automatico: true, regionLora, regionWifi, country, antenas: [] };
}

export interface ValidacionConfig { ok: boolean; errores: string[]; avisos: string[] }

export function validarConfig(c: ConfigRadioStarSeed): ValidacionConfig {
  const errores: string[] = [];
  const avisos: string[] = [];
  if (c.version !== 1) errores.push("Versión de configuración desconocida.");
  if (!regionLoraDe(c.regionLora)) errores.push(`Región LoRa «${c.regionLora}» desconocida.`);
  if (!regionWifiDe(c.regionWifi)) errores.push(`Región Wi-Fi «${c.regionWifi}» desconocida (EU, US o JP).`);
  const ids = new Set<string>();
  for (const a of c.antenas) {
    if (!a.id.trim()) errores.push("Una antena no tiene identificador.");
    if (ids.has(a.id)) errores.push(`Antena «${a.id}» repetida.`);
    ids.add(a.id);
    if (!CLASES_ANTENA.includes(a.clase)) errores.push(`Antena «${a.id}»: clase «${a.clase}» desconocida.`);
    const lora = a.clase === "lora-subghz" || a.clase === "lora-2g4";
    if (!lora && a.pila && a.pila !== "starseed") errores.push(`Antena «${a.id}»: solo las antenas LoRa pueden ir con Meshtastic o Reticulum.`);
    if ((a.clase === "hf" || a.clase === "vhf" || a.clase === "uhf") && (a.capas ?? []).includes("privada")) {
      errores.push(`Antena «${a.id}»: en radioaficionado el contenido no puede ir cifrado, así que no admite la capa privada.`);
    }
    if ((a.clase === "hf" || a.clase === "vhf" || a.clase === "uhf") && !c.indicativo) errores.push(`Antena «${a.id}»: falta el indicativo del operador.`);
    if (a.pila === "reticulum" && lora && !a.reticulum?.puerto) errores.push(`Antena «${a.id}»: falta el puerto del RNode para Reticulum.`);
    if (a.pila === "reticulum" && (a.capas ?? []).includes("privada") && !a.reticulum?.redNombre && !a.reticulum?.redFrase) {
      avisos.push(`Antena «${a.id}»: la capa privada en Reticulum necesita nombre o frase de red (IFAC) para aislarse.`);
    }
    if (a.manual?.potenciaDbm !== undefined && a.manual.potenciaDbm < 0) errores.push(`Antena «${a.id}»: potencia negativa.`);
  }
  return { ok: errores.length === 0, errores, avisos };
}

/** Pasa la configuración por el detector. En modo automático rellena lo no fijado; en manual no toca nada que no esté fijado. */
export function resolverConfig(c: ConfigRadioStarSeed, lecturas: readonly LecturaEspectro[], ahora: number, opts: { permitirSimuladas?: boolean } = {}): ResultadoDetector {
  const antenas: AntenaDetector[] = c.antenas.map((a) => {
    const regionPropia = a.region;
    const region = regionPropia ?? (a.clase.startsWith("wifi") ? c.regionWifi : c.regionLora);
    const esAuto = c.automatico && a.automatico !== false;
    return {
      id: a.id, clase: a.clase, region, capacidades: a.capacidades, indicativo: c.indicativo ?? null, enlace: a.enlace ?? null,
      potenciaActualDbm: a.potenciaActualDbm, usos: a.usos, modo: esAuto ? "automatico" : "manual", manual: a.manual,
    };
  });
  return detectarYElegir({ antenas, lecturas, ahora, permitirSimuladas: opts.permitirSimuladas });
}

/** Canales de Meshtastic que salen de las capas: pública = canal por defecto del preset; privada = canal con PSK de 32 bytes. */
export function canalesPorCapas(capas: readonly CapaMalla[], nombrePreset: string): CanalMeshtastic[] {
  const out: CanalMeshtastic[] = [];
  if (capas.includes("publica")) out.push({ indice: out.length, rol: out.length === 0 ? "PRIMARY" : "SECONDARY", nombre: nombrePreset, largoPsk: 1 });
  if (capas.includes("privada")) out.push({ indice: out.length, rol: out.length === 0 ? "PRIMARY" : "SECONDARY", nombre: "Privado", largoPsk: 32 });
  return out;
}

export interface ExportacionRadios {
  meshtastic: Record<string, ExportMeshtastic>;
  reticulum: ExportReticulum | null;
  wifi: { antenaId: string; netjson: NetJsonRadio; troncal: TroncalUci | null }[];
  avisos: string[];
  errores: string[];
}

const PROTOCOLO_WIFI: Record<string, string> = { ht: "802.11n", vht: "802.11ac", he: "802.11ax", eht: "802.11be" };

/** Exporta lo que el detector eligió (más lo fijado a mano) a Meshtastic, Reticulum y Wi-Fi. Nunca escribe frases ni claves. */
export function exportarTodo(c: ConfigRadioStarSeed, r: ResultadoDetector, opts: { incluirFraseReticulum?: boolean } = {}): ExportacionRadios {
  const avisos: string[] = [];
  const errores: string[] = [];
  const meshtastic: Record<string, ExportMeshtastic> = {};
  const wifi: ExportacionRadios["wifi"] = [];
  const ifaces: InterfazReticulum[] = [...(c.interfacesReticulum ?? [])];
  const porId = new Map<string, EleccionAntena>(r.elecciones.map((e) => [e.antenaId, e]));

  for (const a of c.antenas) {
    const e = porId.get(a.id);
    if (!e || e.estado === "no-apta" || e.estado === "no-controlable") continue;
    if (e.lora && (a.pila === "meshtastic" || a.pila === "starseed" || a.pila === undefined)) {
      if (a.pila === "meshtastic") {
        const region = a.clase === "lora-2g4" ? "LORA_24" : (a.region ?? c.regionLora);
        const p = e.lora.preset ? presetMeshtastic(e.lora.preset) : null;
        const capas = a.capas ?? ["publica"];
        const x = exportarMeshtastic({
          region, usarPreset: !!p, preset: p?.clave, bwKhz: e.lora.bwKhz, sf: e.lora.sf, cr: e.lora.cr, saltos: a.meshtastic?.saltos,
          potenciaDbm: e.potenciaDbm ?? undefined, ranura: e.canal?.numero !== null && e.canal?.numero !== undefined ? e.canal.numero + 1 : undefined,
          rol: a.meshtastic?.rol, txActivo: a.meshtastic?.txActivo, canales: a.meshtastic?.canales ?? canalesPorCapas(capas, p?.nombreCanal ?? "LongFast"),
        });
        meshtastic[a.id] = x;
        avisos.push(...x.avisos.map((m) => `${a.etiqueta}: ${m}`));
        errores.push(...x.errores.map((m) => `${a.etiqueta}: ${m}`));
      }
    }
    if (e.lora && a.pila === "reticulum" && e.canal && e.potenciaDbm !== null) {
      const o = a.reticulum ?? {};
      const privada = (a.capas ?? []).includes("privada");
      ifaces.push({
        nombre: o.nombreInterfaz ?? a.etiqueta, tipo: "RNodeInterface", modo: o.modo,
        redNombre: privada ? o.redNombre : undefined, redFrase: privada ? o.redFrase : undefined, ifacBits: privada ? o.ifacBits : undefined,
        topeAnunciosPct: o.topeAnunciosPct, anuncioTasaObjetivoSeg: o.anuncioTasaObjetivoSeg, anuncioTasaGraciaN: o.anuncioTasaGraciaN,
        anuncioTasaPenalSeg: o.anuncioTasaPenalSeg, opciones: o.puerto ? { port: o.puerto } : {},
        rnode: {
          frecuenciaHz: e.canal.frecuenciaKhz * 1000, anchoHz: e.lora.bwKhz * 1000, potenciaDbm: e.potenciaDbm, sf: e.lora.sf, cr: e.lora.cr,
          limiteAireLargoPct: o.limiteAireLargoPct, limiteAireCortoPct: o.limiteAireCortoPct,
        },
      });
    }
    if (e.wifi && e.canal && e.anchoKhz) {
      const banda = a.clase === "wifi-2g4" ? "2g" : a.clase === "wifi-5g" ? "5g" : "6g";
      const pais = c.regionWifi === "EU" ? undefined : c.regionWifi;
      if (!pais) avisos.push(`${a.etiqueta}: para el router hace falta el país en dos letras (ES, FR…); EU no es un país.`);
      const nj: NetJsonRadio = {
        name: `radio-${a.id}`, protocol: PROTOCOLO_WIFI[e.wifi.estandar], channel: e.canal.numero as number, channel_width: e.anchoKhz / 1000,
        ...(e.potenciaDbm !== null ? { tx_power: e.potenciaDbm } : {}), ...(pais ? { country: pais } : {}),
      };
      wifi.push({ antenaId: a.id, netjson: nj, troncal: e.potenciaDbm !== null ? { banda, canal: e.canal.numero as number, anchoMhz: e.anchoKhz / 1000, pireDbm: e.potenciaDbm } : null });
    }
  }
  let reticulum: ExportReticulum | null = null;
  if (ifaces.length) {
    reticulum = exportarReticulum({ habilitarTransporte: c.habilitarTransporteReticulum ?? false, interfaces: ifaces }, { incluirFrase: opts.incluirFraseReticulum });
    avisos.push(...reticulum.avisos);
    errores.push(...reticulum.errores);
  }
  if (!REGION_BANDS[c.regionLora]) errores.push(`Región LoRa «${c.regionLora}» desconocida.`);
  return { meshtastic, reticulum, wifi, avisos, errores };
}
