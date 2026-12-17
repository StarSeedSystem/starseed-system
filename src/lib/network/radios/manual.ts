/**
 * manual — ajustes a mano por antena encima del detector automático (RADUI1216).
 * ═══════════════════════════════════════════════════════════════════════════════
 * El detector (`detectarYElegir`) respeta a mano el preset, la ranura y la potencia de LoRa y el PHY de BLE, pero no el
 * canal, el ancho ni la potencia de Wi-Fi, ni la banda o el modo de radioaficionado, ni un LoRa personalizado (BW/SF/CR).
 * Esta capa los aplica DESPUÉS, validándolos contra las mismas tablas legales (`canalesValidos`, `perfilAntena`):
 * lo que no es legal o no existe se ignora y se dice por qué (nunca se acepta en silencio ni se inventa).
 * Un campo vacío = automático. Módulo PURO: sin React, sin red.
 */

import { ANCHOS_LORA_KHZ, ANCHOS_WIFI_MHZ, CR_LORA, ESTANDARES_POR_BANDA, MCS_MAXIMO_WIFI, SF_LORA, bitrateLoraBps, mcsMaximoValido, sensibilidadLoraDbm, tasaWifiMbps, canalesDelBloque, type EstandarWifi } from "./modulaciones";
import { detectarYElegir, kbpsUtilesLora, type AntenaDetector, type EleccionAntena, type ResultadoDetector } from "./detector";
import { canalesValidos, perfilAntena } from "./perfiles-antena";
import { aptitudParaUso } from "./usos";
import { resolverConfig, type ConfigAntenaStarSeed, type ConfigRadioStarSeed } from "./modelo-starseed";
import type { LecturaEspectro, MedidaEnlace, UsoDato } from "./tipos";
import { USOS_DATO } from "./tipos";

/** Lo que el usuario fija a mano por antena. Todo opcional: lo que falta lo decide el detector. */
export interface AjusteAntenaUi {
  /** Wi-Fi: canal primario. LoRa: ranura. */
  canalNumero?: number;
  /** Radioaficionado: id del canal (banda), p. ej. «hf-20m». */
  canalId?: string;
  /** Ancho de banda en kHz (Wi-Fi: 20000…320000; LoRa personalizado: el de BW). */
  anchoKhz?: number;
  potenciaDbm?: number;
  /** LoRa: clave de preset de Meshtastic. */
  presetLora?: string;
  /** LoRa personalizado (sustituye al preset). */
  loraPersonalizado?: { sf: number; cr: number };
  /** BLE: id del PHY. */
  phyBle?: string;
  estandarWifi?: EstandarWifi;
  flujos?: number;
  /** Radioaficionado: id del modo. */
  modulacionId?: string;
}

export const CAMPOS_AJUSTE: readonly (keyof AjusteAntenaUi)[] = [
  "canalNumero", "canalId", "anchoKhz", "potenciaDbm", "presetLora", "loraPersonalizado", "phyBle", "estandarWifi", "flujos", "modulacionId",
];

/** ¿Hay algo fijado a mano? */
export function tieneAjustes(a: AjusteAntenaUi | undefined): boolean {
  return !!a && CAMPOS_AJUSTE.some((k) => a[k] !== undefined);
}

const bandaWifi = (clase: string): "2g4" | "5g" | "6g" => (clase === "wifi-2g4" ? "2g4" : clase === "wifi-5g" ? "5g" : "6g");

/** Adapta la configuración para que el detector vea lo que sí entiende (preset, ranura, potencia, PHY, estándar, flujos, anchos). */
export function configParaDetector(c: ConfigRadioStarSeed, ajustes: Readonly<Record<string, AjusteAntenaUi>>): ConfigRadioStarSeed {
  const antenas: ConfigAntenaStarSeed[] = c.antenas.map((a) => {
    const j = ajustes[a.id];
    if (!j || !tieneAjustes(j)) return a;
    const wifi = a.clase.startsWith("wifi");
    const lora = a.clase === "lora-subghz" || a.clase === "lora-2g4";
    const cap = { ...(a.capacidades ?? {}) };
    if (wifi) {
      if (j.estandarWifi) cap.estandaresWifi = [j.estandarWifi];
      if (j.flujos !== undefined) cap.flujos = j.flujos;
      if (j.anchoKhz !== undefined) cap.anchosMhz = [...new Set([20, j.anchoKhz / 1000])];
    }
    const manual = {
      ...(lora && j.canalNumero !== undefined && !j.loraPersonalizado ? { canalNumero: j.canalNumero } : {}),
      ...(lora && j.presetLora && !j.loraPersonalizado ? { presetLora: j.presetLora } : {}),
      ...(a.clase === "ble" && j.phyBle ? { phyBle: j.phyBle } : {}),
      ...((lora || a.clase === "ble") && j.potenciaDbm !== undefined ? { potenciaDbm: j.potenciaDbm } : {}),
    };
    return { ...a, capacidades: cap, manual: Object.keys(manual).length ? manual : undefined };
  });
  return { ...c, antenas };
}

function veredictosDe(e: EleccionAntena, usos: readonly UsoDato[], enlace: MedidaEnlace | null | undefined): void {
  const medido = enlace?.kbpsMedidos;
  const kbps = medido !== undefined && medido !== null ? medido : e.kbpsUtiles;
  const origen = medido !== undefined && medido !== null ? "medido" : "nominal";
  const posibles = new Set(perfilAntena(e.clase, e.clase.startsWith("wifi") || e.clase.startsWith("lora") ? "EU" : "global").usosPosibles);
  e.usos = usos.map((u) => (posibles.has(u) ? aptitudParaUso(u, kbps, origen) : { uso: u, aptitud: "no-apta" as const, kbpsUsados: null, origenKbps: "sin-dato" as const, motivo: `${e.clase} no se usa para ${u}` }));
}

function aplicarWifi(e: EleccionAntena, a: ConfigAntenaStarSeed, region: string, j: AjusteAntenaUi): void {
  const banda = bandaWifi(a.clase);
  const perfil = perfilAntena(a.clase, region);
  if (e.estado === "no-apta" || !e.canal || !e.wifi) return;
  let ancho = (e.anchoKhz ?? 20000) / 1000;
  if (j.anchoKhz !== undefined) {
    const w = j.anchoKhz / 1000;
    if (!ANCHOS_WIFI_MHZ[banda].includes(w)) e.avisos.push(`Ancho manual ${w} MHz no existe en ${banda === "2g4" ? "2,4" : banda === "5g" ? "5" : "6"} GHz: se ignora.`);
    else if (e.wifi.estandar === "ht" && w > 40) e.avisos.push(`Con ${e.wifi.estandar.toUpperCase()} el ancho máximo es 40 MHz: se ignora ${w} MHz.`);
    else if (e.wifi.estandar === "vht" && w > 160) e.avisos.push("Con VHT el ancho máximo es 160 MHz: se ignora el manual.");
    else { ancho = w; }
  }
  let canal = e.canal;
  let tocado = j.anchoKhz !== undefined && ancho === j.anchoKhz / 1000;
  const legales = canalesValidos(a.clase, region, ancho * 1000);
  if (j.canalNumero !== undefined) {
    const c = legales.find((x) => x.numero === j.canalNumero);
    if (!c) e.avisos.push(`El canal ${j.canalNumero} no es legal a ${ancho} MHz en ${region}: se ignora.`);
    else if (c.dfs && a.capacidades?.dfs !== true) e.avisos.push(`El canal ${j.canalNumero} exige DFS (detección de radar) y esta antena no lo declara: se ignora.`);
    else { canal = c; tocado = true; }
  } else if (tocado && !legales.some((x) => x.id === canal.id)) {
    canal = legales[0] ?? canal;
  }
  if (tocado) {
    const bloque = canalesDelBloque(banda, canal.numero as number, ancho) ?? [canal.numero as number];
    e.canal = canal;
    e.bloque = bloque;
    e.anchoKhz = ancho * 1000;
    const mcs = mcsMaximoValido(e.wifi.estandar, ancho, e.wifi.flujos) ?? e.wifi.mcsMax;
    e.wifi.mcsMax = mcs;
    e.modulacionDetalle = `OFDM ${e.wifi.estandar.toUpperCase()}, MCS hasta ${mcs}, ${e.wifi.flujos} flujo(s): la tarjeta adapta el MCS dentro de ese tope`;
    const tasa = tasaWifiMbps(e.wifi.estandar, mcs, ancho, e.wifi.flujos);
    e.kbpsNominal = tasa === null ? e.kbpsNominal : tasa * 1000;
    e.kbpsUtiles = e.kbpsNominal;
    e.motivos.push(`${j.canalNumero !== undefined ? `canal ${canal.numero}` : "canal"} a ${ancho} MHz fijado a mano`);
    e.estado = "manual"; e.basadoEn = "manual";
  }
  if (j.estandarWifi && e.wifi.estandar === j.estandarWifi) e.motivos.push(`estándar ${j.estandarWifi.toUpperCase()} fijado a mano`);
  if (j.flujos !== undefined) e.motivos.push(`${e.wifi.flujos} flujo(s) espaciales fijados a mano`);
  if (j.potenciaDbm !== undefined) {
    const tope = Math.min(canal.potenciaMaxDbm ?? Infinity, a.capacidades?.potenciaMaxDbm ?? Infinity, perfil.potenciaMaxDbm ?? Infinity);
    if (j.potenciaDbm < 0) e.avisos.push("Potencia manual negativa: se ignora.");
    else if (j.potenciaDbm > tope) e.avisos.push(`Potencia manual ${j.potenciaDbm} dBm supera el tope (${tope} dBm): se ignora.`);
    else { e.potenciaDbm = j.potenciaDbm; e.motivos.push(`potencia ${j.potenciaDbm} dBm fijada a mano`); e.estado = "manual"; e.basadoEn = "manual"; }
  }
}

function aplicarLoraPersonalizado(e: EleccionAntena, a: ConfigAntenaStarSeed, region: string, j: AjusteAntenaUi): void {
  if (!j.loraPersonalizado || e.estado === "no-apta") return;
  const dos4 = a.clase === "lora-2g4";
  const regionClave = dos4 ? "LORA_24" : region;
  const { sf, cr } = j.loraPersonalizado;
  const bw = j.anchoKhz;
  const anchosOk = dos4 ? [203.125, 406.25, 812.5, 1625] : [...ANCHOS_LORA_KHZ];
  if (!SF_LORA.includes(sf) || !CR_LORA.includes(cr)) { e.avisos.push("LoRa personalizado: SF de 5 a 12 y CR de 5 a 8; se ignora."); return; }
  if (bw === undefined || !anchosOk.includes(bw)) { e.avisos.push("LoRa personalizado: falta un ancho de banda válido; se ignora."); return; }
  const canales = canalesValidos(a.clase, regionClave, bw);
  if (canales.length === 0) { e.avisos.push(`El ancho de ${bw} kHz no cabe en ${regionClave}: se ignora el LoRa personalizado.`); return; }
  const canal = (j.canalNumero !== undefined ? canales.find((c) => c.numero === j.canalNumero) : undefined) ?? canales[0];
  if (j.canalNumero !== undefined && canal.numero !== j.canalNumero) e.avisos.push(`La ranura ${j.canalNumero} no existe con ${bw} kHz: se usa la ${canal.numero}.`);
  const perfil = perfilAntena(a.clase, region);
  e.canal = canal;
  e.anchoKhz = bw;
  e.modulacionId = "lora-css";
  e.modulacionDetalle = `LoRa SF${sf}, BW ${bw} kHz, CR 4/${cr} (personalizado)`;
  e.lora = { preset: null, sf, bwKhz: bw, cr, sensibilidadDbm: sensibilidadLoraDbm(sf, bw) };
  const bps = bitrateLoraBps(sf, bw, cr);
  e.kbpsNominal = bps / 1000;
  e.kbpsUtiles = kbpsUtilesLora(bps, perfil.dutyPct);
  e.motivos.push(`LoRa personalizado fijado a mano: SF${sf}, BW ${bw} kHz, CR 4/${cr}, ranura ${canal.numero}`);
  e.estado = "manual"; e.basadoEn = "manual";
  if (j.potenciaDbm !== undefined) {
    const tope = Math.min(perfil.potenciaMaxDbm ?? Infinity, a.capacidades?.potenciaMaxDbm ?? Infinity);
    if (j.potenciaDbm >= 0 && j.potenciaDbm <= tope) { e.potenciaDbm = j.potenciaDbm; e.motivos.push(`potencia ${j.potenciaDbm} dBm fijada a mano`); }
    else e.avisos.push(`Potencia manual ${j.potenciaDbm} dBm fuera de 0…${tope} dBm: se ignora.`);
  }
}

function aplicarHam(e: EleccionAntena, a: ConfigAntenaStarSeed, j: AjusteAntenaUi): void {
  if (e.estado === "no-apta") return;
  const perfil = perfilAntena(a.clase, "global");
  let tocado = false;
  if (j.canalId) {
    const c = perfil.canales.find((x) => x.id === j.canalId);
    if (!c) e.avisos.push(`La banda «${j.canalId}» no existe en ${a.clase}: se ignora.`);
    else { e.canal = c; tocado = true; e.motivos.push(`banda ${c.id} fijada a mano`); }
  }
  if (j.modulacionId) {
    const m = perfil.modulaciones.find((x) => x.id === j.modulacionId);
    if (!m) e.avisos.push(`El modo «${j.modulacionId}» no existe en ${a.clase}: se ignora.`);
    else { e.modulacionId = m.id; e.modulacionDetalle = m.etiqueta; e.kbpsNominal = m.kbpsNominal; e.kbpsUtiles = m.kbpsNominal; tocado = true; e.motivos.push(`modo ${m.etiqueta} fijado a mano`); }
  }
  if (j.potenciaDbm !== undefined) {
    const tope = e.canal ? (perfil.canales.find((c) => c.id === e.canal!.id)?.potenciaMaxDbm ?? perfil.potenciaMaxDbm) : perfil.potenciaMaxDbm;
    if (j.potenciaDbm >= 0 && (tope === null || tope === undefined || j.potenciaDbm <= tope)) { e.potenciaDbm = j.potenciaDbm; tocado = true; e.motivos.push(`potencia ${j.potenciaDbm} dBm fijada a mano`); }
    else e.avisos.push(`Potencia manual ${j.potenciaDbm} dBm supera el tope de la banda (${tope} dBm): se ignora.`);
  }
  if (tocado) { e.estado = "manual"; e.basadoEn = "manual"; }
}

/** Reparto por uso: antenas aptas ordenadas de mejor a peor (misma regla que el detector). */
export function repartoPorUsoDe(elecciones: readonly EleccionAntena[]): ResultadoDetector["repartoPorUso"] {
  const rango = { optima: 0, apta: 1, limitada: 2, "no-apta": 3 } as const;
  const out = {} as ResultadoDetector["repartoPorUso"];
  for (const u of USOS_DATO) {
    out[u] = elecciones
      .map((e) => ({ e, v: e.usos.find((x) => x.uso === u) }))
      .filter((x): x is { e: EleccionAntena; v: NonNullable<typeof x.v> } => !!x.v && x.v.aptitud !== "no-apta")
      .sort((x, y) => rango[x.v.aptitud] - rango[y.v.aptitud] || (y.v.kbpsUsados ?? 0) - (x.v.kbpsUsados ?? 0) || x.e.antenaId.localeCompare(y.e.antenaId))
      .map((x) => ({ antenaId: x.e.antenaId, aptitud: x.v.aptitud, kbps: x.v.kbpsUsados }));
  }
  return out;
}

export interface OpcionesResolver {
  permitirSimuladas?: boolean;
  /** Apagado: no se usa ninguna lectura del espectro (salen valores conservadores y lo fijado a mano). */
  usarLecturas?: boolean;
}

/**
 * Decide la configuración de todas las antenas: detector automático + ajustes a mano. Puro y determinista.
 * Con `automatico` apagado en una antena (o en la neurona) solo vale lo fijado a mano; el resto, conservador.
 */
export function resolverConManuales(
  c: ConfigRadioStarSeed, ajustes: Readonly<Record<string, AjusteAntenaUi>>, lecturas: readonly LecturaEspectro[], ahora: number, opts: OpcionesResolver = {},
): ResultadoDetector {
  const usar = opts.usarLecturas !== false;
  const cfg = configParaDetector(c, ajustes);
  const r = resolverConfig(cfg, usar ? lecturas : [], ahora, { permitirSimuladas: opts.permitirSimuladas });
  if (!usar) r.avisos.push("Detector apagado: no se usan lecturas del espectro; las elecciones son valores conservadores o lo fijado a mano.");
  for (const e of r.elecciones) {
    const a = c.antenas.find((x) => x.id === e.antenaId);
    const j = ajustes[e.antenaId];
    if (!a || !j || !tieneAjustes(j)) continue;
    const lora = a.clase === "lora-subghz" || a.clase === "lora-2g4";
    const region = a.region ?? (a.clase.startsWith("wifi") ? c.regionWifi : c.regionLora);
    if (a.clase.startsWith("wifi")) aplicarWifi(e, a, region, j);
    else if (lora) aplicarLoraPersonalizado(e, a, region, j);
    else if (a.clase === "hf" || a.clase === "vhf" || a.clase === "uhf") aplicarHam(e, a, j);
    // Los veredictos de uso se recalculan con la tasa que quedó
    const usos = e.usos.map((u) => u.uso);
    veredictosDe(e, usos.length ? usos : (a.usos ?? [...USOS_DATO]), a.enlace);
    if (e.estado === "no-apta") continue;
  }
  r.repartoPorUso = repartoPorUsoDe(r.elecciones);
  return r;
}

export { detectarYElegir, ESTANDARES_POR_BANDA, MCS_MAXIMO_WIFI };
export type { AntenaDetector };
