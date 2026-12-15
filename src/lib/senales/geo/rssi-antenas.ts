import type { AntenaMarca } from "./marcas";

export interface LecturaRssi {
  kind: "ble" | "wifi";
  dbm: number;
  t: number;
}

export function calidadDeRssi(dbm: number): number | null {
  if (!Number.isFinite(dbm)) return null;
  if (dbm <= -110) return 0;
  if (dbm >= -40) return 1;
  const result = Math.max(0, Math.min(1, (dbm + 110) / 70));
  return Math.round(result * 100) / 100;
}

export function rssiMasReciente(
  lecturas: readonly LecturaRssi[],
  kind: "ble" | "wifi",
  ahora: number,
  vigenciaMs = 60_000
): LecturaRssi | null {
  const válidas = lecturas.filter(
    (l) => l.kind === kind && l.t !== null && ahora - l.t <= vigenciaMs
  );
  if (válidas.length === 0) return null;
  return válidas.reduce((a, b) => (b.t > a.t ? b : a));
}

export function aplicarRssi(
  antenas: readonly AntenaMarca[],
  lecturas: readonly LecturaRssi[],
  ahora: number
): AntenaMarca[] {
  const vigenciaMs = 60_000;
  return antenas.map((antena) => {
    if (antena.calidad !== null) {
      return antena;
    }
    if (antena.kind !== "ble" && antena.kind !== "wifi") {
      return antena;
    }
    const lectura = rssiMasReciente(lecturas, antena.kind, ahora, vigenciaMs);
    if (!lectura) {
      return antena;
    }
    const calidad = calidadDeRssi(lectura.dbm);
    const resultado: AntenaMarca = {
      ...antena,
      calidad,
      medida: true,
      t: lectura.t,
      valor: `${antena.valor} · señal ${lectura.dbm} dBm`,
      fuente: "RSSI leído por la radio de este aparato",
    };
    delete resultado.nota;
    return resultado;
  });
}