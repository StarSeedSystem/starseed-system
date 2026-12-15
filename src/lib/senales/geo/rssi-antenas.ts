/**
 * rssi-antenas — calidad real por RSSI de Bluetooth y Wi-Fi en las antenas del Mapa (BKL1214).
 * ═════════════════════════════════════════════════════════════════════════════════════════════
 * El §12.2 del contrato (`architecture/mapa-de-senales.md`) dice: «Sin fuente todavía: nivel de
 * señal (RSSI) de Bluetooth y de Wi-Fi por aparato». Este módulo aplica las lecturas RSSI que la
 * radio del propio aparato ya midió a las antenas del Mapa (`AntenaMarca`), con la MISMA escala del
 * espectrómetro (adaptadores `espectro/adaptadores`): −110 dBm = 0 · −40 dBm = 1.
 *
 * Regla de honestidad del contrato: solo se pinta lo medido. Sin lectura vigente, la antena queda
 * igual (sin número inventado); si la antena YA tiene calidad medida de un enlace, lo medido del
 * enlace gana y no se toca.
 *
 * Puro: sin React, sin red, sin `node:*`.
 */

import type { AntenaMarca } from "./marcas";

/** Una lectura RSSI medida por la radio de este aparato, con su hora (epoch ms). */
export interface LecturaRssi {
  kind: "ble" | "wifi";
  /** Nivel de señal en dBm (negativo). */
  dbm: number;
  /** Hora de la medida (epoch ms). */
  t: number;
}

/** Vigencia por defecto de una lectura RSSI (una lectura más vieja no pinta). */
export const VIGENCIA_RSSI_MS = 60_000;

export function calidadDeRssi(dbm: number): number | null {
  if (typeof dbm !== "number" || !Number.isFinite(dbm)) return null;
  const cruda = dbm <= -110 ? 0 : dbm >= -40 ? 1 : (dbm + 110) / 70;
  const redondeada = Math.round(cruda * 100) / 100;
  return Math.max(0, Math.min(1, redondeada));
}

export function rssiMasReciente(
  lecturas: readonly LecturaRssi[],
  kind: "ble" | "wifi",
  ahora: number,
  vigenciaMs: number = VIGENCIA_RSSI_MS,
): LecturaRssi | null {
  let mejor: LecturaRssi | null = null;
  for (const l of lecturas ?? []) {
    if (!l || l.kind !== kind) continue;
    if (typeof l.t !== "number" || !Number.isFinite(l.t)) continue;
    if (ahora - l.t < 0 || ahora - l.t > vigenciaMs) continue;
    if (!mejor || l.t > mejor.t) mejor = l;
  }
  return mejor;
}

const FUENTE_RSSI = "RSSI leído por la radio de este aparato";

export function aplicarRssi(
  antenas: readonly AntenaMarca[],
  lecturas: readonly LecturaRssi[],
  ahora: number,
): AntenaMarca[] {
  return (antenas ?? []).map((a) => {
    if (a.kind !== "ble" && a.kind !== "wifi") return a;
    // Lo medido del enlace gana: una antena con calidad ya medida no se toca.
    if (a.calidad !== null) return a;
    const lectura = rssiMasReciente(lecturas, a.kind, ahora);
    if (!lectura) return a;
    const calidad = calidadDeRssi(lectura.dbm);
    if (calidad === null) return a;
    return {
      ...a,
      calidad,
      medida: true,
      t: lectura.t,
      valor: `${a.valor} · señal ${lectura.dbm} dBm`,
      fuente: FUENTE_RSSI,
      nota: undefined,
    } as AntenaMarca;
  });
}
