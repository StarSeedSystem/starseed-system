import type { AntenaMarca } from "./marcas";

export type KindRssi = "ble" | "wifi";

export interface LecturaRssi {
  kind: KindRssi;
  dbm: number;
  t: number;
}

export function calidadDeRssi(dbm: number): number | null {
  if (!Number.isFinite(dbm)) return null;
  if (dbm <= -110) return 0;
  if (dbm >= -40) return 1;
  const valor = (dbm + 110) / 70;
  return Math.round(valor * 100) / 100;
}

export function rssiMasReciente(
  lecturas: readonly LecturaRssi[],
  kind: "ble" | "wifi",
  ahora: number,
  vigenciaMs = 60_000,
): LecturaRssi | null {
  const dentroVigencia = lecturas.filter(
    (l) => l.kind === kind && l.t >= ahora - vigenciaMs && l.t <= ahora,
  );
  if (dentroVigencia.length === 0) return null;
  return dentroVigencia.reduce((a, b) => (b.t > a.t ? b : a));
}

export function aplicarRssi(
  antenas: readonly AntenaMarca[],
  lecturas: readonly LecturaRssi[],
  ahora: number,
): AntenaMarca[] {
  const resultado = [...antenas];

  for (let i = 0; i < resultado.length; i++) {
    const antena = resultado[i];
    if (antena.calidad !== null) continue;

    if (antena.kind !== "ble" && antena.kind !== "wifi") continue;

    const lectura = rssiMasReciente(lecturas, antena.kind, ahora);
    if (!lectura) continue;

    const calidad = calidadDeRssi(lectura.dbm);
    if (calidad === null) continue;

    resultado[i] = {
      ...antena,
      calidad,
      medida: true,
      t: lectura.t,
      valor: `${antena.valor} · señal ${lectura.dbm} dBm`,
      fuente: "RSSI leído por la radio de este aparato",
      nota: undefined,
    };
  }

  return resultado;
}