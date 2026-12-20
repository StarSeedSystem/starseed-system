/**
 * escaneo-nativo — lecturas del espectro desde el escaneo PROPIO de la app nativa (Wi-Fi y BLE) (RAD1217B).
 * ═══════════════════════════════════════════════════════════════════════════════
 * La app de StarSeed OS (native/src-tauri) puede dar dos cosas:
 *   · `radio_escaneo` (RAD1217B, nueva): redes Wi-Fi cercanas (canal/banda o frecuencia, ancho, RSSI, ruido) y los
 *     anuncios BLE oídos (RSSI, canal si el sistema lo da). Sin direcciones MAC ni nombres: no hacen falta para el espectro.
 *   · `ble_estado` (ya existía, BLE1108A): los vecinos StarSeed oídos por Bluetooth, con su RSSI.
 * Aquí se convierte todo en `LecturaEspectro` y se mezcla con lo que había (escaneo de Wi-Fi del sistema por
 * `/api/mando/radio-local` y señales publicadas por la malla) con una prioridad honesta: nativa real > lo de hoy > nada.
 * Nunca inventa: sin hora, sin RSSI o sin frecuencia válida no hay lectura; la interfaz dice de dónde sale cada dato.
 * Módulo PURO: sin React, sin red, sin `node:*`.
 */

import type { RadioLocal } from "@/lib/mando/radio-local-tipos";
import type { SenalEspectro } from "@/lib/senales/espectro/tipos";
import { EDAD_MAX_LECTURA_MS } from "./detector";
import { frecuenciaCanalWifiKhz, juntarLecturas, type FuenteEspectroInfo } from "./lecturas-fuentes";
import type { LecturaEspectro } from "./tipos";

export const FUENTE_WIFI_NATIVO = "escaneo nativo Wi-Fi";
export const FUENTE_BLE_NATIVO = "escaneo nativo BLE";
export const SIN_ESCANEO_NATIVO = "sin escaneo nativo en este medio: abre la app de StarSeed OS";

/** Canales de anuncio de BLE (Bluetooth Core 5.x, Vol 6 Parte B §1.4.1). */
export const CANALES_ANUNCIO_BLE = [37, 38, 39] as const;
/** Ancho de un canal BLE: 2 MHz (misma fuente). */
const ANCHO_BLE_KHZ = 2_000;

/**
 * Frecuencia central (kHz) de un canal BLE. Fuente: Bluetooth Core 5.x, Vol 6 Parte B §1.4.1:
 * anuncio 37 = 2402, 38 = 2426, 39 = 2480 MHz; datos 0–10 = 2404 + 2·k MHz; 11–36 = 2428 + 2·(k − 11) MHz.
 */
export function frecuenciaBleKhz(canal: number): number | null {
  if (!Number.isInteger(canal) || canal < 0 || canal > 39) return null;
  if (canal === 37) return 2_402_000;
  if (canal === 38) return 2_426_000;
  if (canal === 39) return 2_480_000;
  return (canal <= 10 ? 2404 + 2 * canal : 2428 + 2 * (canal - 11)) * 1000;
}

export type EstadoEscaneo = "ok" | "sin-permiso" | "apagado" | "no-disponible";

export interface RedEscaneoNativo { frecuenciaKhz: number; anchoKhz: number | null; rssiDbm: number | null; ruidoDbm: number | null }
export interface AnuncioBleNativo { rssiDbm: number; canal: number | null; vistoHaceMs: number }

/** Lo que devuelve `radio_escaneo`, ya saneado. */
export interface EscaneoNativo {
  v: 1;
  /** epoch ms del escaneo (la hora de las lecturas, no la de ahora). */
  medidoMs: number;
  plataforma: string;
  wifi: { estado: EstadoEscaneo; motivo: string; redes: RedEscaneoNativo[] } | null;
  ble: { estado: EstadoEscaneo; motivo: string; dispositivos: AnuncioBleNativo[] } | null;
}

type Reg = Record<string, unknown>;
const esReg = (x: unknown): x is Reg => typeof x === "object" && x !== null && !Array.isArray(x);
/** Número finito o null; cualquier otro tipo (texto incluido) es `undefined` = dato roto. */
const numONulo = (x: unknown): number | null | undefined => (x === null || x === undefined ? null : typeof x === "number" && Number.isFinite(x) ? x : undefined);
const ESTADOS: readonly EstadoEscaneo[] = ["ok", "sin-permiso", "apagado", "no-disponible"];
const estadoDe = (x: unknown): EstadoEscaneo => (ESTADOS.includes(x as EstadoEscaneo) ? (x as EstadoEscaneo) : "no-disponible");
const motivoDe = (x: unknown): string => (typeof x === "string" ? x.slice(0, 200) : "");
const TOPE = 128;

function redDe(r: unknown): RedEscaneoNativo | null {
  if (!esReg(r)) return null;
  const rssi = numONulo(r.rssi_dbm), ruido = numONulo(r.ruido_dbm), ancho = numONulo(r.ancho_mhz), fMhz = numONulo(r.frecuencia_mhz), canal = numONulo(r.canal);
  if (rssi === undefined || ruido === undefined || ancho === undefined || fMhz === undefined || canal === undefined) return null;
  const banda = r.banda === "2,4 GHz" || r.banda === "5 GHz" || r.banda === "6 GHz" ? r.banda : null;
  // La frecuencia que da el sistema manda (Android); si no, la del canal y la banda (macOS)
  const f = fMhz !== null && fMhz >= 2400 && fMhz <= 7125 ? Math.round(fMhz * 1000) : frecuenciaCanalWifiKhz(banda, canal);
  if (f === null) return null;
  return {
    frecuenciaKhz: f, anchoKhz: ancho !== null && ancho > 0 && ancho <= 320 ? ancho * 1000 : null,
    rssiDbm: rssi !== null && rssi >= -127 && rssi < 20 ? rssi : null, ruidoDbm: ruido !== null && ruido < 0 ? ruido : null,
  };
}

function anuncioDe(d: unknown): AnuncioBleNativo | null {
  if (!esReg(d)) return null;
  const rssi = numONulo(d.rssi_dbm), canal = numONulo(d.canal), hace = numONulo(d.visto_hace_ms);
  // 127 = «sin dato» en CoreBluetooth; -127 es el suelo que pone la app
  if (typeof rssi !== "number" || rssi <= -127 || rssi >= 20 || canal === undefined || hace === undefined) return null;
  return { rssiDbm: rssi, canal: canal !== null && frecuenciaBleKhz(canal) !== null ? canal : null, vistoHaceMs: Math.max(0, hace ?? 0) };
}

/** Sanea lo que dio `radio_escaneo`. Null si no es un escaneo (o no tiene hora). No copia direcciones ni nombres. */
export function leerEscaneoNativo(x: unknown): EscaneoNativo | null {
  if (!esReg(x) || x.v !== 1) return null;
  const medido = numONulo(x.medido_ms);
  if (typeof medido !== "number" || medido <= 0) return null;
  const w = esReg(x.wifi) ? x.wifi : null, b = esReg(x.ble) ? x.ble : null;
  return {
    v: 1, medidoMs: medido, plataforma: typeof x.plataforma === "string" ? x.plataforma.slice(0, 20) : "desconocida",
    wifi: w ? { estado: estadoDe(w.estado), motivo: motivoDe(w.motivo), redes: (Array.isArray(w.redes) ? w.redes : []).slice(0, TOPE).map(redDe).filter((r): r is RedEscaneoNativo => r !== null) } : null,
    ble: b ? { estado: estadoDe(b.estado), motivo: motivoDe(b.motivo), dispositivos: (Array.isArray(b.dispositivos) ? b.dispositivos : []).slice(0, TOPE).map(anuncioDe).filter((d): d is AnuncioBleNativo => d !== null) } : null,
  };
}

const PLATAFORMAS: Record<string, string> = { macos: "Mac", android: "Android", ios: "iPhone/iPad", windows: "Windows", linux: "Linux" };
/** Nombre legible del medio («Mac», «Android»…). */
export function etiquetaPlataforma(p: string | null | undefined): string {
  return (p && PLATAFORMAS[p]) || p || "app";
}

/** Un anuncio BLE como lecturas: en su canal si el sistema lo dice; si no, en los tres de anuncio (allí es donde se oyen). */
function lecturasBle(rssi: number, canal: number | null, medidoEn: number, fuente: string): LecturaEspectro[] {
  const canales = canal !== null ? [canal] : [...CANALES_ANUNCIO_BLE];
  return canales.map((c) => ({ frecuenciaKhz: frecuenciaBleKhz(c)!, anchoKhz: ANCHO_BLE_KHZ, potenciaDbm: rssi, fuente, medidoEn, origen: "medida" as const }));
}

/** Lecturas del escaneo nativo (Wi-Fi y BLE). Lo de hace más de 5 minutos (`EDAD_MAX_LECTURA_MS`) no entra. */
export function lecturasDeEscaneoNativo(e: EscaneoNativo | null | undefined, ahora: number): LecturaEspectro[] {
  if (!e) return [];
  const medio = etiquetaPlataforma(e.plataforma);
  const out: LecturaEspectro[] = [];
  if (e.wifi?.estado === "ok" && ahora - e.medidoMs <= EDAD_MAX_LECTURA_MS) {
    for (const r of e.wifi.redes) {
      if (r.rssiDbm === null) continue;
      out.push({ frecuenciaKhz: r.frecuenciaKhz, anchoKhz: r.anchoKhz, potenciaDbm: r.rssiDbm, ruidoDbm: r.ruidoDbm, fuente: `${FUENTE_WIFI_NATIVO} · ${medio}`, medidoEn: e.medidoMs, origen: "medida" });
    }
  }
  if (e.ble?.estado === "ok") {
    for (const d of e.ble.dispositivos) {
      const t = e.medidoMs - d.vistoHaceMs;
      if (ahora - t > EDAD_MAX_LECTURA_MS) continue;
      out.push(...lecturasBle(d.rssiDbm, d.canal, t, `${FUENTE_BLE_NATIVO} · ${medio}`));
    }
  }
  return out;
}

/** Lo mínimo de `ble_estado` que hace falta (ver `leerEstadoBle` en `@/lib/malla/bluetooth-directo`). */
export interface EstadoBleMinimo { disponible: boolean; radio: string; plataforma: string; vecinos: readonly { id: string; rssi: number; visto_hace_ms: number }[] }

/** Lecturas de los vecinos BLE que ya da `ble_estado` (solo con la radio encendida). La hora es la del último anuncio oído. */
export function lecturasDeVecinosBle(est: EstadoBleMinimo | null | undefined, ahora: number): LecturaEspectro[] {
  if (!est?.disponible || est.radio !== "encendida") return [];
  const fuente = `${FUENTE_BLE_NATIVO} · ${etiquetaPlataforma(est.plataforma)}`;
  const out: LecturaEspectro[] = [];
  for (const v of est.vecinos) {
    if (!Number.isFinite(v.rssi) || v.rssi <= -127 || v.rssi >= 20) continue;
    const t = ahora - Math.max(0, v.visto_hace_ms || 0);
    if (ahora - t > EDAD_MAX_LECTURA_MS) continue;
    out.push(...lecturasBle(v.rssi, null, t, fuente));
  }
  return out;
}

export interface OrigenDatosEspectro { nativo: boolean; texto: string }

/** Una frase para la interfaz: de dónde salen los datos que se pintan. Las etiquetas nativas son el medio («Mac»). */
export function rotuloOrigenDatos(x: { wifiNativo: string | null; bleNativo: string | null; wifiSistema: boolean; senales: boolean; enApp?: boolean; motivoApp?: string | null }): OrigenDatosEspectro {
  const nativas = [x.wifiNativo && `Wi-Fi · ${x.wifiNativo}`, x.bleNativo && `BLE · ${x.bleNativo}`].filter(Boolean) as string[];
  const otras = [x.wifiSistema && "escaneo de Wi-Fi del sistema (Genesis local)", x.senales && "señales publicadas por la malla"].filter(Boolean) as string[];
  if (nativas.length) return { nativo: true, texto: [`escaneo nativo ${nativas.join(" · ")}`, ...otras].join(" + ") };
  const falta = x.enApp ? `la app no dio escaneo nativo${x.motivoApp ? `: ${x.motivoApp}` : ""}` : SIN_ESCANEO_NATIVO;
  return { nativo: false, texto: [...otras, falta].join(" · ") };
}

export interface EntradaNativo {
  /** Último `radio_escaneo` saneado (null si la app no lo trae o no se está en la app). */
  escaneo: EscaneoNativo | null;
  /** Último `ble_estado` (null fuera de la app). */
  estadoBle: EstadoBleMinimo | null;
  /** ¿Corre dentro de la app nativa? */
  enApp: boolean;
  /** Por qué no hay `radio_escaneo` (p. ej. «esta versión de la app no lo trae»). */
  motivo: string | null;
}

/**
 * Junta todas las fuentes con prioridad: nativa real > lo de hoy > nada. Con escaneo nativo de Wi-Fi no se repite el
 * del sistema (es el mismo aire, visto por la misma tarjeta); BLE del escaneo nativo si lo hay, si no de `ble_estado`.
 * Las señales publicadas por la malla se suman siempre (vienen de otros aparatos, con su fuente).
 */
export function juntarLecturasConNativo(
  entrada: { radioLocal: RadioLocal | null | undefined; radioLocalDisponible: boolean; senales: readonly SenalEspectro[]; senalesEstado: string; senalesMotivo?: string; nativo: EntradaNativo },
  ahora: number,
): { lecturas: LecturaEspectro[]; fuentes: FuenteEspectroInfo[]; origen: OrigenDatosEspectro } {
  const base = juntarLecturas(entrada);
  const { escaneo, estadoBle, enApp, motivo } = entrada.nativo;
  const delEscaneo = lecturasDeEscaneoNativo(escaneo, ahora);
  const wifiN = delEscaneo.filter((l) => l.fuente.startsWith(FUENTE_WIFI_NATIVO));
  let bleN = delEscaneo.filter((l) => l.fuente.startsWith(FUENTE_BLE_NATIVO));
  let bleDe: "escaneo" | "vecinos" | null = bleN.length ? "escaneo" : null;
  if (!bleN.length) { bleN = lecturasDeVecinosBle(estadoBle, ahora); if (bleN.length) bleDe = "vecinos"; }
  const medioEsc = etiquetaPlataforma(escaneo?.plataforma);
  const medioBle = bleDe === "vecinos" ? etiquetaPlataforma(estadoBle?.plataforma) : medioEsc;
  const sinApp = enApp ? (motivo ?? "la app no devolvió el escaneo") : SIN_ESCANEO_NATIVO;

  const fWifi: FuenteEspectroInfo = wifiN.length
    ? { id: "wifi-nativo", etiqueta: "Escaneo nativo de Wi-Fi", estado: "con-lecturas", motivo: `redes cercanas medidas por la app (${medioEsc})`, lecturas: wifiN.length }
    : escaneo?.wifi
      ? { id: "wifi-nativo", etiqueta: "Escaneo nativo de Wi-Fi", estado: escaneo.wifi.estado === "ok" ? "sin-lecturas" : "no-disponible", motivo: escaneo.wifi.estado === "ok" ? "la app no vio redes con canal y RSSI" : (escaneo.wifi.motivo || `estado: ${escaneo.wifi.estado}`), lecturas: 0 }
      : { id: "wifi-nativo", etiqueta: "Escaneo nativo de Wi-Fi", estado: "no-disponible", motivo: sinApp, lecturas: 0 };
  const fBle: FuenteEspectroInfo = bleN.length
    ? { id: "ble-nativo", etiqueta: "Escaneo nativo de Bluetooth (BLE)", estado: "con-lecturas", motivo: bleDe === "escaneo" ? `anuncios BLE oídos por la app (${medioBle})` : `vecinos StarSeed oídos por Bluetooth (${medioBle}); sin canal: se pintan en los de anuncio 37/38/39`, lecturas: bleN.length }
    : escaneo?.ble && escaneo.ble.estado !== "ok"
      ? { id: "ble-nativo", etiqueta: "Escaneo nativo de Bluetooth (BLE)", estado: "no-disponible", motivo: escaneo.ble.motivo || `estado: ${escaneo.ble.estado}`, lecturas: 0 }
      : estadoBle
        ? { id: "ble-nativo", etiqueta: "Escaneo nativo de Bluetooth (BLE)", estado: estadoBle.radio === "encendida" ? "sin-lecturas" : "no-disponible", motivo: estadoBle.radio === "encendida" ? "la radio está encendida pero no oyó a nadie en los últimos 5 minutos" : `Bluetooth: ${estadoBle.radio}`, lecturas: 0 }
        : { id: "ble-nativo", etiqueta: "Escaneo nativo de Bluetooth (BLE)", estado: "no-disponible", motivo: enApp ? "la app no devolvió el estado del Bluetooth" : SIN_ESCANEO_NATIVO, lecturas: 0 };

  // Con Wi-Fi nativo, el escaneo del sistema no se suma (mismo aire): se dice en su fuente
  const fuentesBase = base.fuentes.map((f) =>
    f.id === "wifi-sistema" && wifiN.length && f.estado === "con-lecturas"
      ? { ...f, estado: "sin-lecturas" as const, motivo: "no se suma: ya se usa el escaneo nativo de Wi-Fi (mismo aire, sin repetir)", lecturas: 0 }
      : f);
  const restoBase = wifiN.length ? base.lecturas.filter((l) => l.fuente !== "escaneo de Wi-Fi del sistema") : base.lecturas;
  const wifiSistema = !wifiN.length && restoBase.some((l) => l.fuente === "escaneo de Wi-Fi del sistema");
  const senales = restoBase.some((l) => l.fuente !== "escaneo de Wi-Fi del sistema");
  return {
    lecturas: [...wifiN, ...bleN, ...restoBase],
    fuentes: [fWifi, fBle, ...fuentesBase],
    origen: rotuloOrigenDatos({ wifiNativo: wifiN.length ? medioEsc : null, bleNativo: bleN.length ? medioBle : null, wifiSistema, senales, enApp, motivoApp: motivo }),
  };
}
