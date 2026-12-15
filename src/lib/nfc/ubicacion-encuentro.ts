
import type { RegistroEncuentro } from "./encuentros";
import type { ViaAcercar } from "./respaldo";

export interface PosicionExacta { lat: number; lon: number; precisionM?: number; en: number }

export interface PuntoEncuentro { 
  id: string; 
  neuronaId: string; 
  lat: number; 
  lon: number; 
  en: number; 
  via: ViaAcercar; 
  visibilidad: "privada" | "publica"; 
  origen: "medida" 
}

export function puntoDeEncuentro(r: RegistroEncuentro, pos: PosicionExacta | null, sentido: "recibido" | "emitido"): PuntoEncuentro | null {
  if (r.ubicacion === "no" || !pos) return null;
  if (pos.lat < -90 || pos.lat > 90 || pos.lon < -180 || pos.lon > 180 || Number.isNaN(pos.lat) || Number.isNaN(pos.lon)) return null;
  if (Math.abs(r.en - pos.en) > 120_000) return null;
  
  return {
    id: `${r.id}:${sentido}`,
    neuronaId: r.neuronaId,
    lat: pos.lat,
    lon: pos.lon,
    en: r.en,
    via: r.via,
    visibilidad: r.ubicacion === "privada" ? "privada" : "publica",
    origen: "medida"
  };
}

export function puntosVisibles(puntos: readonly PuntoEncuentro[], quien: "yo" | "otro"): PuntoEncuentro[] {
  if (quien === "yo") return [...puntos];
  return puntos.filter(p => p.visibilidad === "publica");
}

export function fusionarPuntos(a: PuntoEncuentro[], b: PuntoEncuentro[], max = 200): PuntoEncuentro[] {
  const map = new Map<string, PuntoEncuentro>();
  for (const p of [...a, ...b]) {
    map.set(p.id, p);
  }
  return Array.from(map.values())
    .sort((a, b) => b.en - a.en)
    .slice(0, max);
}
