// Punto de encuentro para el mapa de señales (NFC1214C).
// Módulo puro: sin red, disco ni Node. Funciona sin conexión.

import type { ViaAcercar } from "./respaldo";
import type { RegistroEncuentro } from "./encuentros";

export interface PosicionExacta {
  lat: number;
  lon: number;
  precisionM?: number;
  en: number;
}

export interface PuntoEncuentro {
  id: string;
  neuronaId: string;
  lat: number;
  lon: number;
  en: number;
  via: ViaAcercar;
  visibilidad: "privada" | "publica";
  origen: "medida";
}

export function puntoDeEncuentro(
  r: RegistroEncuentro,
  pos: PosicionExacta | null,
  sentido: "recibido" | "emitido"
): PuntoEncuentro | null {
  if (r.ubicacion === "no") return null;
  if (pos === null) return null;
  if (!Number.isFinite(pos.lat) || !Number.isFinite(pos.lon)) return null;
  if (pos.lat < -90 || pos.lat > 90) return null;
  if (pos.lon < -180 || pos.lon > 180) return null;
  if (Math.abs(r.en - pos.en) > 120_000) return null;

  return {
    id: `${r.id}:${sentido}`,
    neuronaId: r.neuronaId,
    lat: pos.lat,
    lon: pos.lon,
    en: r.en,
    via: r.via,
    visibilidad: r.ubicacion,
    origen: "medida",
  };
}

export function puntosVisibles(
  puntos: readonly PuntoEncuentro[],
  quien: "yo" | "otro"
): PuntoEncuentro[] {
  if (quien === "yo") return [...puntos];
  return puntos.filter((p) => p.visibilidad === "publica");
}

export function fusionarPuntos(
  a: readonly PuntoEncuentro[],
  b: readonly PuntoEncuentro[],
  max = 200
): PuntoEncuentro[] {
  const combinados = [...a, ...b];
  const unicos = new Map<string, PuntoEncuentro>();
  for (const p of combinados) {
    const existente = unicos.get(p.id);
    if (!existente || p.en > existente.en) {
      unicos.set(p.id, p);
    }
  }
  return Array.from(unicos.values())
    .sort((x, y) => y.en - x.en)
    .slice(0, max);
}
