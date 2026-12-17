/**
 * detector — detector multiespectro automático (RAD1216).
 * ═══════════════════════════════════════════════════════════════════════════════
 * A partir de lecturas del espectro (reales o «sin fuente») y de las capacidades de cada antena, elige canal,
 * modulación, ancho y potencia POR ANTENA y dice, para cada uso, si esa antena sirve. En «automático» (defecto)
 * se recalcula cada vez que cambian las lecturas; cada elección lleva su motivo legible.
 *
 * Honestidad: sin lecturas útiles NO inventa: usa un valor conservador y dice «sin lecturas». Las lecturas
 * simuladas se descartan salvo `permitirSimuladas` y entonces el resultado queda marcado como simulado.
 * Una radio (LoRa, Wi-Fi, radioaficionado) usa UNA configuración a la vez: el canal, el ancho y la modulación
 * son de la antena; lo que cambia por uso es la aptitud.
 * Módulo PURO.
 */

import { solapan } from "@/lib/senales/espectro/bandas";
import { ajustarEnlace } from "@/lib/network/routers-malla/automodulacion";
import { BANDAS_RADIOAFICIONADO } from "@/ai/astraura/mesh/camr/regulacion";
import {
  ANCHOS_WIFI_MHZ, ESTANDARES_POR_BANDA, MCS_MAXIMO_WIFI, PHY_BLE, mcsMaximoValido, bitrateLoraBps, canalesDelBloque, sensibilidadLoraDbm, tasaWifiMbps,
  type EstandarWifi,
} from "./modulaciones";
import { PRESETS_MESHTASTIC, presetMeshtastic, PRESET_MESHTASTIC_DEFECTO } from "./meshtastic";
import { canalesValidos, perfilAntena, type PerfilAntena } from "./perfiles-antena";
import { aptitudParaUso, usosPorPrioridad, type VeredictoUso } from "./usos";
import type { CanalRadio, ClaseAntena, LecturaEspectro, MedidaEnlace, UsoDato } from "./tipos";

/** Margen de enlace objetivo (dB). Fuente: algoritmo ADR de LoRaWAN (margen de instalación de 10 dB). */
export const MARGEN_ENLACE_DB = 10;
/** Paso de potencia (dB). Fuente: LoRaWAN ADR (pasos de 2 dB). */
export const PASO_POTENCIA_DB = 2;
/** Potencia por defecto sin medidas: criterio conservador de StarSeed (10 dBm o el tope de la región si es menor). */
export const POTENCIA_DEFECTO_DBM = 10;
/** Edad máxima de una lectura para decidir con ella (ms). Criterio de StarSeed: 5 min. */
export const EDAD_MAX_LECTURA_MS = 300_000;

export interface CapacidadesAntena {
  /** Anchos que admite ESTE hardware (MHz). Sin dato: solo 20 MHz. */
  anchosMhz?: number[];
  /** Potencia máxima del hardware (dBm). */
  potenciaMaxDbm?: number;
  /** Estándares Wi-Fi del chip. Sin dato: el mínimo seguro de la banda. */
  estandaresWifi?: EstandarWifi[];
  /** Flujos espaciales (MIMO). */
  flujos?: number;
  /** BLE Coded PHY. */
  phyCodedBle?: boolean;
  /** Admite DFS (detección de radar) en 5 GHz. */
  dfs?: boolean;
}

export interface AjusteManual {
  canalNumero?: number;
  anchoKhz?: number;
  potenciaDbm?: number;
  presetLora?: string;
  phyBle?: string;
}

export interface AntenaDetector {
  id: string;
  clase: ClaseAntena;
  region: string;
  capacidades?: CapacidadesAntena;
  /** Indicativo de radioaficionado del operador. */
  indicativo?: string | null;
  enlace?: MedidaEnlace | null;
  /** Potencia con la que se midió el enlace (dBm); sin ella no se baja la potencia. */
  potenciaActualDbm?: number;
  /** Usos a servir; por defecto, todos los que la clase admite. */
  usos?: UsoDato[];
  /** «automatico» (defecto) o «manual» con ajustes que se validan. */
  modo?: "automatico" | "manual";
  manual?: AjusteManual;
}

export interface EntradaDetector {
  antenas: readonly AntenaDetector[];
  lecturas: readonly LecturaEspectro[];
  ahora: number;
  edadMaxMs?: number;
  /** Solo para pruebas y demostración: deja entrar lecturas «simulada» (el resultado queda marcado). */
  permitirSimuladas?: boolean;
}

export type EstadoEleccion = "elegida" | "conservadora" | "manual" | "no-controlable" | "no-apta";

export interface EleccionAntena {
  antenaId: string;
  clase: ClaseAntena;
  estado: EstadoEleccion;
  canal: CanalRadio | null;
  /** Canales de 20 MHz que ocupa el bloque (Wi-Fi). */
  bloque?: number[];
  modulacionId: string | null;
  modulacionDetalle: string | null;
  anchoKhz: number | null;
  potenciaDbm: number | null;
  lora?: { preset: string | null; sf: number; bwKhz: number; cr: number; sensibilidadDbm: number | null };
  wifi?: { estandar: EstandarWifi; mcsMax: number; flujos: number };
  kbpsNominal: number | null;
  /** kbps útiles tras el ciclo de trabajo legal (null si no hay tasa). */
  kbpsUtiles: number | null;
  usos: VeredictoUso[];
  motivos: string[];
  avisos: string[];
  basadoEn: "lecturas" | "defecto-conservador" | "manual" | "sin-control";
  lecturasUsadas: number;
  simulada: boolean;
}

export interface ResultadoDetector {
  elecciones: EleccionAntena[];
  /** Para cada uso, las antenas ordenadas de mejor a peor (solo aptitud ≠ no-apta). */
  repartoPorUso: Record<UsoDato, { antenaId: string; aptitud: VeredictoUso["aptitud"]; kbps: number | null }[]>;
  lecturasUtiles: number;
  lecturasDescartadas: { motivo: string; cantidad: number }[];
  avisos: string[];
  generadoEn: number;
}

/* ── Filtro de lecturas ──────────────────────────────────────────────────────── */

export function filtrarLecturas(
  lecturas: readonly LecturaEspectro[], ahora: number, edadMaxMs = EDAD_MAX_LECTURA_MS, permitirSimuladas = false,
): { utiles: LecturaEspectro[]; descartadas: { motivo: string; cantidad: number }[] } {
  const cuenta = new Map<string, number>();
  const nota = (m: string) => cuenta.set(m, (cuenta.get(m) ?? 0) + 1);
  const utiles: LecturaEspectro[] = [];
  for (const l of lecturas) {
    if (!Number.isFinite(l.frecuenciaKhz) || l.frecuenciaKhz <= 0) nota("frecuencia no válida");
    else if (!l.fuente || !l.fuente.trim()) nota("sin fuente");
    else if (l.origen === "simulada" && !permitirSimuladas) nota("simulada (no se decide con ella)");
    else if (l.medidoEn === null || !Number.isFinite(l.medidoEn)) nota("sin hora");
    else if (ahora - l.medidoEn > edadMaxMs) nota("demasiado vieja");
    else if (l.medidoEn - ahora > 60_000) nota("hora en el futuro");
    else utiles.push(l);
  }
  return { utiles, descartadas: [...cuenta].map(([motivo, cantidad]) => ({ motivo, cantidad })) };
}

/* ── Interferencia ───────────────────────────────────────────────────────────── */

interface Interferencia { n: number; potenciaSumaDbm: number | null; maximaDbm: number | null; ocupacion: number }

function interferenciaEn(centroKhz: number, anchoKhz: number, lecturas: readonly LecturaEspectro[]): Interferencia {
  let mw = 0, n = 0, max: number | null = null, occ = 0;
  for (const l of lecturas) {
    if (l.propia) continue;
    if (!solapan({ frecuenciaKhz: centroKhz, anchoKhz }, { frecuenciaKhz: l.frecuenciaKhz, anchoKhz: l.anchoKhz ?? 1 })) continue;
    n++;
    if (l.potenciaDbm !== null && Number.isFinite(l.potenciaDbm)) {
      mw += 10 ** (l.potenciaDbm / 10);
      max = max === null ? l.potenciaDbm : Math.max(max, l.potenciaDbm);
    }
    if (l.ocupacion !== null && l.ocupacion !== undefined) occ = Math.max(occ, Math.min(1, Math.max(0, l.ocupacion)));
  }
  return { n, potenciaSumaDbm: mw > 0 ? 10 * Math.log10(mw) : null, maximaDbm: max, ocupacion: occ };
}

/** Orden: menos ocupación, luego menos potencia recibida. Criterio interno de ordenación, no una medida. */
function peor(a: Interferencia, b: Interferencia): number {
  if (a.ocupacion !== b.ocupacion) return a.ocupacion - b.ocupacion;
  return (a.potenciaSumaDbm ?? -200) - (b.potenciaSumaDbm ?? -200);
}

const redondea = (v: number, d = 1): number => Math.round(v * 10 ** d) / 10 ** d;

/* ── Piezas comunes ──────────────────────────────────────────────────────────── */

function base(a: AntenaDetector, perfil: PerfilAntena, simulada: boolean): EleccionAntena {
  return {
    antenaId: a.id, clase: a.clase, estado: "conservadora", canal: null, modulacionId: null, modulacionDetalle: null, anchoKhz: null,
    potenciaDbm: null, kbpsNominal: null, kbpsUtiles: null, usos: [], motivos: [], avisos: [...perfil.avisos], basadoEn: "defecto-conservador",
    lecturasUsadas: 0, simulada,
  };
}

function usosDe(a: AntenaDetector, perfil: PerfilAntena): UsoDato[] {
  const pedidos = a.usos && a.usos.length ? a.usos : perfil.usosPosibles;
  return usosPorPrioridad(pedidos);
}

function veredictos(e: EleccionAntena, a: AntenaDetector, perfil: PerfilAntena): void {
  const medido = a.enlace?.kbpsMedidos;
  const kbps = medido !== undefined && medido !== null ? medido : e.kbpsUtiles;
  const origen = medido !== undefined && medido !== null ? "medido" : "nominal";
  e.usos = usosDe(a, perfil).map((u) => {
    if (!perfil.usosPosibles.includes(u)) {
      return { uso: u, aptitud: "no-apta" as const, kbpsUsados: null, origenKbps: "sin-dato" as const, motivo: `${a.clase} no se usa para ${u}` };
    }
    return aptitudParaUso(u, kbps, origen);
  });
}

function potenciaBase(a: AntenaDetector, perfil: PerfilAntena, e: EleccionAntena): number | null {
  const topes = [perfil.potenciaMaxDbm, a.capacidades?.potenciaMaxDbm].filter((v): v is number => typeof v === "number");
  if (topes.length === 0) return null;
  const tope = Math.min(...topes);
  const pot = Math.min(POTENCIA_DEFECTO_DBM, tope);
  e.motivos.push(`potencia ${pot} dBm: valor conservador (tope ${tope} dBm)`);
  return pot;
}

/* ── Wi-Fi ───────────────────────────────────────────────────────────────────── */

function wifi(a: AntenaDetector, perfil: PerfilAntena, lecturas: readonly LecturaEspectro[], simulada: boolean): EleccionAntena {
  const e = base(a, perfil, simulada);
  const banda = a.clase === "wifi-2g4" ? "2g4" : a.clase === "wifi-5g" ? "5g" : "6g";
  if (perfil.canales.length === 0) {
    e.estado = "no-apta";
    e.motivos.push("sin canales para esta región: no se elige nada");
    return e;
  }
  const estandares = (a.capacidades?.estandaresWifi?.filter((s) => ESTANDARES_POR_BANDA[banda].includes(s)) ?? []).length
    ? (a.capacidades!.estandaresWifi!.filter((s) => ESTANDARES_POR_BANDA[banda].includes(s)))
    : [banda === "6g" ? "he" : banda === "5g" ? "vht" : "ht"] as EstandarWifi[];
  const orden = ESTANDARES_POR_BANDA[banda];
  const est = [...estandares].sort((x, y) => orden.indexOf(x) - orden.indexOf(y)).pop() as EstandarWifi;
  const flujos = Math.max(1, Math.min(8, Math.floor(a.capacidades?.flujos ?? 1)));
  const pedidos = usosDe(a, perfil);
  const quiereAncho = pedidos.includes("video") || pedidos.includes("archivos");
  const soportados = (a.capacidades?.anchosMhz ?? [20]).filter((w) => ANCHOS_WIFI_MHZ[banda].includes(w))
    .filter((w) => !(est === "ht" && w > 40) && !(est === "vht" && w > 160)).sort((x, y) => y - x);
  const anchos = quiereAncho ? soportados : [20];
  const utiles = lecturas.filter((l) => perfil.canales.some((c) => solapan({ frecuenciaKhz: c.frecuenciaKhz, anchoKhz: 20000 }, { frecuenciaKhz: l.frecuenciaKhz, anchoKhz: l.anchoKhz ?? 1 })));
  e.lecturasUsadas = utiles.length;
  const permiteDfs = a.capacidades?.dfs === true;

  let elegido: { canal: CanalRadio; ancho: number; bloque: number[] } | null = null;
  for (const w of anchos.length ? anchos : [20]) {
    const candidatos = canalesValidos(a.clase, perfil.region, w * 1000).map((c) => ({ c, bloque: canalesDelBloque(banda, c.numero as number, w) as number[] }))
      .filter((x) => x.bloque && (permiteDfs || banda !== "5g" || !x.bloque.some((n) => n >= 52 && n <= 144)));
    if (candidatos.length === 0) continue;
    if (utiles.length === 0) {
      const preferidos = banda === "2g4" ? [1, 6, 11] : banda === "5g" ? [36, 40, 44, 48] : [5, 21, 37, 53];
      const por = candidatos.find((x) => preferidos.includes(x.c.numero as number)) ?? candidatos[0];
      elegido = { canal: por.c, ancho: w, bloque: por.bloque };
      e.motivos.push(`sin lecturas del espectro: canal ${por.c.numero} a ${w} MHz (${banda === "2g4" ? "canales 1/6/11 sin solapes" : banda === "5g" ? "sin DFS" : "canal de escaneo preferido"})`);
      break;
    }
    let mejor = candidatos[0], mejorI = interferenciaEn(0, 0, []);
    let primera = true;
    for (const cand of candidatos) {
      const centro = cand.bloque.reduce((s, n) => s + (perfil.canales.find((c) => c.numero === n)?.frecuenciaKhz ?? 0), 0) / cand.bloque.length;
      const i = interferenciaEn(centro, w * 1000, utiles);
      if (primera || peor(i, mejorI) < 0) { mejor = cand; mejorI = i; primera = false; }
    }
    // Un bloque ancho solo vale si está limpio; si no, se prueba el ancho siguiente
    if (w > 20 && (mejorI.ocupacion > 0 || mejorI.n > 0) && anchos.length > 1 && w !== anchos[anchos.length - 1]) continue;
    elegido = { canal: mejor.c, ancho: w, bloque: mejor.bloque };
    e.motivos.push(
      `canal ${mejor.c.numero} a ${w} MHz: el menos ocupado de ${candidatos.length} candidatos con ${utiles.length} lecturas reales` +
        (mejorI.n ? ` (${mejorI.n} señales vistas${mejorI.maximaDbm !== null ? `, la más fuerte ${redondea(mejorI.maximaDbm)} dBm` : ""})` : " (sin señales vistas en ese bloque)"),
    );
    break;
  }
  if (!elegido) {
    e.estado = "no-apta";
    e.motivos.push("ningún canal legal admite el ancho y las reglas pedidas");
    return e;
  }
  e.estado = utiles.length ? "elegida" : "conservadora";
  e.basadoEn = utiles.length ? "lecturas" : "defecto-conservador";
  e.canal = elegido.canal;
  e.bloque = elegido.bloque;
  e.anchoKhz = elegido.ancho * 1000;
  e.modulacionId = `wifi-${est}`;
  const mcsTope = mcsMaximoValido(est, elegido.ancho, flujos) ?? MCS_MAXIMO_WIFI[est];
  e.wifi = { estandar: est, mcsMax: mcsTope, flujos };
  e.modulacionDetalle = `OFDM ${est.toUpperCase()}, MCS hasta ${mcsTope}, ${flujos} flujo(s): la tarjeta adapta el MCS dentro de ese tope`;
  const tasa = tasaWifiMbps(est, mcsTope, elegido.ancho, flujos);
  e.kbpsNominal = tasa === null ? null : tasa * 1000;
  e.kbpsUtiles = e.kbpsNominal;

  let pot = potenciaBase(a, perfil, e);
  const pireMax = Math.min(elegido.canal.potenciaMaxDbm ?? Infinity, a.capacidades?.potenciaMaxDbm ?? Infinity);
  if (pot !== null && Number.isFinite(pireMax)) pot = Math.min(pot, pireMax);
  e.potenciaDbm = pot;
  const en = a.enlace;
  if (en && pot !== null && en.snrDb !== null && en.snrDb !== undefined && en.reintentosPct !== null && en.reintentosPct !== undefined) {
    const lim = { anchosMhz: [...new Set([20, ...soportados])].sort((x, y) => x - y), pireMaxDbm: Number.isFinite(pireMax) ? pireMax : pot };
    const r = ajustarEnlace({ anchoMhz: elegido.ancho, potenciaDbm: pot }, [{ snrDb: en.snrDb, reintentosPct: en.reintentosPct }], lim);
    if (r.anchoMhz !== elegido.ancho || r.potenciaDbm !== pot) {
      e.anchoKhz = r.anchoMhz * 1000;
      e.potenciaDbm = r.potenciaDbm;
      e.motivos.push(`ajuste por el enlace medido (SNR ${en.snrDb} dB, ${en.reintentosPct} % de reintentos): ${r.motivo}`);
      const t2 = tasaWifiMbps(est, mcsMaximoValido(est, r.anchoMhz, flujos) ?? MCS_MAXIMO_WIFI[est], r.anchoMhz, flujos);
      e.kbpsNominal = t2 === null ? e.kbpsNominal : t2 * 1000;
      e.kbpsUtiles = e.kbpsNominal;
    }
  }
  veredictos(e, a, perfil);
  return e;
}

/* ── LoRa ────────────────────────────────────────────────────────────────────── */

export function kbpsUtilesLora(bps: number, dutyPct: number | null): number {
  return (bps / 1000) * Math.min(1, (dutyPct ?? 100) / 100);
}

function lora(a: AntenaDetector, perfil: PerfilAntena, lecturas: readonly LecturaEspectro[], simulada: boolean): EleccionAntena {
  const e = base(a, perfil, simulada);
  const ancho24 = a.clase === "lora-2g4";
  const regionClave = ancho24 ? "LORA_24" : perfil.region;
  if (!perfil.regionReconocida) {
    e.estado = "no-apta";
    e.motivos.push(`región LoRa «${a.region}» desconocida: no se elige canal ni potencia`);
    return e;
  }
  // Preset: el más rápido con margen suficiente sobre el enlace medido; sin medida, el de Meshtastic por defecto
  let preset = presetMeshtastic(PRESET_MESHTASTIC_DEFECTO)!;
  const rssi = a.enlace?.rssiDbm;
  let medido = false;
  if (a.manual?.presetLora) {
    const p = presetMeshtastic(a.manual.presetLora);
    if (p) { preset = p; e.motivos.push(`preset ${p.clave} fijado a mano`); } else e.avisos.push(`Preset manual «${a.manual.presetLora}» no existe: se ignora.`);
  } else if (rssi !== undefined && rssi !== null && Number.isFinite(rssi)) {
    const factor = ancho24 ? 3.25 : 1;
    const validos = PRESETS_MESHTASTIC.filter((p) => {
      const s = sensibilidadLoraDbm(p.sf, p.bwKhz * factor);
      return s !== null && rssi - s >= MARGEN_ENLACE_DB;
    }).sort((x, y) => bitrateLoraBps(y.sf, y.bwKhz, y.cr) - bitrateLoraBps(x.sf, x.bwKhz, x.cr));
    if (validos.length) { preset = validos[0]; medido = true; e.motivos.push(`preset ${preset.clave}: el más rápido con ≥ ${MARGEN_ENLACE_DB} dB de margen sobre el enlace medido (${rssi} dBm)`); }
    else { preset = PRESETS_MESHTASTIC.find((p) => p.clave === "LONG_SLOW") as typeof preset; medido = true; e.avisos.push(`El enlace medido (${rssi} dBm) no da ${MARGEN_ENLACE_DB} dB de margen ni con el preset más robusto: se usa LONG_SLOW y puede fallar.`); }
  } else {
    e.motivos.push(`sin medida de enlace: preset ${preset.clave} (el de Meshtastic por defecto)`);
  }
  const bwKhz = ancho24 ? preset.bwKhz * 3.25 : preset.bwKhz;
  const canales = canalesValidos(a.clase, regionClave, bwKhz);
  if (canales.length === 0) {
    e.estado = "no-apta";
    e.motivos.push(`el ancho de ${bwKhz} kHz no cabe en ${regionClave}`);
    return e;
  }
  const utiles = lecturas.filter((l) => canales.some((c) => solapan({ frecuenciaKhz: c.frecuenciaKhz, anchoKhz: c.anchoKhz }, { frecuenciaKhz: l.frecuenciaKhz, anchoKhz: l.anchoKhz ?? 1 })));
  e.lecturasUsadas = utiles.length;
  let canal = canales[0];
  const man = a.manual?.canalNumero !== undefined ? canales.find((c) => c.numero === a.manual!.canalNumero) : undefined;
  if (man) { canal = man; e.motivos.push(`ranura ${man.numero} fijada a mano`); }
  else if (utiles.length === 0) {
    // Ranura por defecto del firmware: hash del nombre del canal; aquí se toma la de Meshtastic para ese preset
    canal = canales[Math.min(canales.length - 1, defectoRanura(preset.nombreCanal, canales.length))];
    e.motivos.push(`sin lecturas del espectro: ranura ${canal.numero} (la que elige Meshtastic por el nombre «${preset.nombreCanal}»)`);
  } else {
    let mejor = canales[0], mi = interferenciaEn(mejor.frecuenciaKhz, mejor.anchoKhz, utiles);
    for (const c of canales.slice(1)) {
      const i = interferenciaEn(c.frecuenciaKhz, c.anchoKhz, utiles);
      if (peor(i, mi) < 0) { mejor = c; mi = i; }
    }
    canal = mejor;
    e.motivos.push(`ranura ${canal.numero}: la menos ocupada de ${canales.length} con ${utiles.length} lecturas reales` + (mi.n ? ` (${mi.n} señales vistas)` : " (sin señales vistas)"));
  }
  e.canal = canal;
  e.anchoKhz = bwKhz;
  e.modulacionId = "lora-css";
  e.modulacionDetalle = `LoRa SF${preset.sf}, BW ${bwKhz} kHz, CR 4/${preset.cr} (${preset.clave})`;
  e.lora = { preset: preset.clave, sf: preset.sf, bwKhz, cr: preset.cr, sensibilidadDbm: sensibilidadLoraDbm(preset.sf, bwKhz) };
  const bps = bitrateLoraBps(preset.sf, bwKhz, preset.cr);
  e.kbpsNominal = bps / 1000;
  e.kbpsUtiles = kbpsUtilesLora(bps, perfil.dutyPct);
  if (perfil.dutyPct !== null && perfil.dutyPct < 100) e.avisos.push(`Ciclo de trabajo legal del ${perfil.dutyPct} %: la tasa útil se reduce a ${redondea(e.kbpsUtiles, 3)} kbps.`);

  let pot = potenciaBase(a, perfil, e);
  const sens = e.lora.sensibilidadDbm;
  if (pot !== null && medido && rssi !== undefined && rssi !== null && sens !== null && a.potenciaActualDbm !== undefined) {
    const exceso = rssi - sens - MARGEN_ENLACE_DB;
    const pasos = Math.max(0, Math.floor(exceso / PASO_POTENCIA_DB));
    const nueva = Math.max(0, Math.min(pot, a.potenciaActualDbm) - pasos * PASO_POTENCIA_DB);
    if (pasos > 0) e.motivos.push(`potencia ${nueva} dBm: sobran ${redondea(exceso)} dB de margen y se bajan ${pasos * PASO_POTENCIA_DB} dB (pasos de ${PASO_POTENCIA_DB} dB)`);
    pot = pasos > 0 ? nueva : pot;
  }
  if (a.manual?.potenciaDbm !== undefined) {
    if (perfil.potenciaMaxDbm !== null && a.manual.potenciaDbm > perfil.potenciaMaxDbm) e.avisos.push(`Potencia manual ${a.manual.potenciaDbm} dBm supera el tope de la región (${perfil.potenciaMaxDbm} dBm): se ignora.`);
    else { pot = a.manual.potenciaDbm; e.motivos.push(`potencia ${pot} dBm fijada a mano`); }
  }
  e.potenciaDbm = pot;
  e.estado = a.manual?.canalNumero !== undefined || a.manual?.presetLora ? "manual" : utiles.length || medido ? "elegida" : "conservadora";
  e.basadoEn = a.manual && (man || a.manual.presetLora) ? "manual" : utiles.length || medido ? "lecturas" : "defecto-conservador";
  veredictos(e, a, perfil);
  return e;
}

/** Ranura por defecto de Meshtastic: djb2 del nombre del canal módulo el número de ranuras (firmware, `RadioInterface`). */
function defectoRanura(nombre: string, total: number): number {
  let h = 5381;
  for (const b of new TextEncoder().encode(nombre)) h = (((h << 5) + h) + b) >>> 0;
  return h % total;
}

/* ── BLE ─────────────────────────────────────────────────────────────────────── */

function ble(a: AntenaDetector, perfil: PerfilAntena, _l: readonly LecturaEspectro[], simulada: boolean): EleccionAntena {
  const e = base(a, perfil, simulada);
  const pedidos = usosDe(a, perfil);
  const soloRobustos = pedidos.every((u) => u === "balizas" || u === "mensajes" || u === "sincronia");
  const rssi = a.enlace?.rssiDbm;
  let phy = PHY_BLE[0];
  // Sensibilidad de referencia exigida por la especificación: −70 dBm en LE 1M y 2M (Core 5.0, vol. 6 parte A §4.1)
  if (a.manual?.phyBle && PHY_BLE.some((p) => p.id === a.manual!.phyBle)) {
    phy = PHY_BLE.find((p) => p.id === a.manual!.phyBle)!;
    e.motivos.push(`${phy.etiqueta} fijado a mano`);
    e.estado = "manual"; e.basadoEn = "manual";
  } else if (soloRobustos && a.capacidades?.phyCodedBle) {
    phy = PHY_BLE[3];
    e.motivos.push("solo usos de poco caudal y la antena admite Coded PHY: S=8, el de más alcance");
    e.estado = "elegida"; e.basadoEn = "lecturas";
  } else if (!soloRobustos && rssi !== undefined && rssi !== null && rssi >= -70 + MARGEN_ENLACE_DB) {
    phy = PHY_BLE[1];
    e.motivos.push(`${rssi} dBm medidos dejan ${MARGEN_ENLACE_DB} dB sobre la sensibilidad de referencia (−70 dBm): LE 2M`);
    e.estado = "elegida"; e.basadoEn = "lecturas";
  } else {
    e.motivos.push("sin medida suficiente: LE 1M, el PHY obligatorio de toda antena BLE");
  }
  e.modulacionId = phy.id;
  e.modulacionDetalle = `${phy.etiqueta} (${phy.familia})`;
  e.anchoKhz = 2000;
  e.kbpsNominal = phy.kbpsNominal;
  e.kbpsUtiles = phy.kbpsNominal;
  e.motivos.push("el canal no se fija: BLE salta de frecuencia solo entre los 37 de datos (salto de frecuencia adaptativo)");
  const topes = [perfil.potenciaMaxDbm, a.capacidades?.potenciaMaxDbm].filter((v): v is number => typeof v === "number");
  e.potenciaDbm = topes.length ? Math.min(POTENCIA_DEFECTO_DBM, ...topes) : null;
  veredictos(e, a, perfil);
  return e;
}

/* ── Radioaficionado ─────────────────────────────────────────────────────────── */

function ham(a: AntenaDetector, perfil: PerfilAntena, lecturas: readonly LecturaEspectro[], simulada: boolean): EleccionAntena {
  const e = base(a, perfil, simulada);
  if (!a.indicativo || !a.indicativo.trim()) {
    e.estado = "no-apta";
    e.motivos.push("la banda de radioaficionado exige el indicativo del operador: sin él no se transmite");
    return e;
  }
  const utiles = lecturas.filter((l) => perfil.canales.some((c) => solapan({ frecuenciaKhz: c.frecuenciaKhz, anchoKhz: c.anchoKhz }, { frecuenciaKhz: l.frecuenciaKhz, anchoKhz: l.anchoKhz ?? 1 })));
  e.lecturasUsadas = utiles.length;
  let mejor = perfil.canales[0], mi = interferenciaEn(mejor.frecuenciaKhz, mejor.anchoKhz, utiles);
  for (const c of perfil.canales.slice(1)) {
    const i = interferenciaEn(c.frecuenciaKhz, c.anchoKhz, utiles);
    if (utiles.length && peor(i, mi) < 0) { mejor = c; mi = i; }
  }
  const b = BANDAS_RADIOAFICIONADO[mejor.id];
  e.canal = mejor;
  e.motivos.push(utiles.length ? `banda ${b.nombre}: la menos ocupada de ${perfil.canales.length}` : `sin lecturas: banda ${b.nombre}`);
  const mod = perfil.modulaciones[0];
  e.modulacionId = mod.id;
  e.modulacionDetalle = mod.etiqueta;
  e.anchoKhz = perfil.anchosKhz[0] ?? null;
  e.kbpsNominal = mod.kbpsNominal;
  e.kbpsUtiles = mod.kbpsNominal;
  e.potenciaDbm = Math.min(POTENCIA_DEFECTO_DBM, b.potenciaDbm);
  e.estado = utiles.length ? "elegida" : "conservadora";
  e.basadoEn = utiles.length ? "lecturas" : "defecto-conservador";
  e.avisos.push("Contenido sin cifrar: en radioaficionado solo se firma. La capa privada no puede usar esta antena.");
  veredictos(e, a, perfil);
  return e;
}

/* ── Antenas que no se controlan ─────────────────────────────────────────────── */

function sinControl(a: AntenaDetector, perfil: PerfilAntena, simulada: boolean): EleccionAntena {
  const e = base(a, perfil, simulada);
  e.estado = perfil.canales.length || a.clase !== "satelite" ? "no-controlable" : "no-apta";
  e.basadoEn = "sin-control";
  e.motivos.push(a.clase === "satelite" ? "satélite: sin datos fiables de canales ni modulaciones" : `${a.clase} no se controla desde StarSeed: solo se lee lo que mide`);
  veredictos(e, a, perfil);
  return e;
}

/* ── Entrada principal ───────────────────────────────────────────────────────── */

/**
 * Elige canal, modulación, ancho y potencia para cada antena. Puro y determinista: mismas entradas, mismo resultado.
 * Se vuelve a llamar cada vez que cambian las lecturas o las medidas: eso es el modo automático.
 */
export function detectarYElegir(entrada: EntradaDetector): ResultadoDetector {
  const { utiles, descartadas } = filtrarLecturas(entrada.lecturas, entrada.ahora, entrada.edadMaxMs, entrada.permitirSimuladas);
  const hayCosasSimuladas = utiles.some((l) => l.origen === "simulada");
  const avisos: string[] = [];
  if (hayCosasSimuladas) avisos.push("SIMULACIÓN: hay lecturas simuladas en esta decisión; no son mediciones reales.");
  if (utiles.length === 0) avisos.push("Sin lecturas útiles del espectro: todas las elecciones son valores conservadores, no medidas.");
  const elecciones: EleccionAntena[] = [];
  for (const a of entrada.antenas) {
    const perfil = perfilAntena(a.clase, a.region);
    const simulada = hayCosasSimuladas;
    let e: EleccionAntena;
    switch (a.clase) {
      case "wifi-2g4": case "wifi-5g": case "wifi-6g": e = wifi(a, perfil, utiles, simulada); break;
      case "lora-subghz": case "lora-2g4": e = lora(a, perfil, utiles, simulada); break;
      case "ble": e = ble(a, perfil, utiles, simulada); break;
      case "hf": case "vhf": case "uhf": e = ham(a, perfil, utiles, simulada); break;
      default: e = sinControl(a, perfil, simulada);
    }
    if (e.estado === "no-apta" && e.usos.length === 0) {
      e.usos = usosDe(a, perfil).map((u) => ({ uso: u, aptitud: "no-apta" as const, kbpsUsados: null, origenKbps: "sin-dato" as const, motivo: e.motivos[0] ?? "sin configuración posible" }));
    }
    elecciones.push(e);
  }
  const repartoPorUso = {} as ResultadoDetector["repartoPorUso"];
  const rango = { optima: 0, apta: 1, limitada: 2, "no-apta": 3 } as const;
  for (const u of ["voz", "video", "archivos", "control-remoto", "sincronia", "mensajes", "balizas"] as UsoDato[]) {
    repartoPorUso[u] = elecciones
      .map((e) => ({ e, v: e.usos.find((x) => x.uso === u) }))
      .filter((x): x is { e: EleccionAntena; v: VeredictoUso } => !!x.v && x.v.aptitud !== "no-apta")
      .sort((x, y) => rango[x.v.aptitud] - rango[y.v.aptitud] || (y.v.kbpsUsados ?? 0) - (x.v.kbpsUsados ?? 0) || x.e.antenaId.localeCompare(y.e.antenaId))
      .map((x) => ({ antenaId: x.e.antenaId, aptitud: x.v.aptitud, kbps: x.v.kbpsUsados }));
  }
  return { elecciones, repartoPorUso, lecturasUtiles: utiles.length, lecturasDescartadas: descartadas, avisos, generadoEn: entrada.ahora };
}
