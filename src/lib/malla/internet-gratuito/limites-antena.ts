/**
 * internet-gratuito/limites-antena — cuántos kb/s da y usa cada antena en la malla pública (INT1222).
 * Contrato: `architecture/internet-gratuito-malla-1222.md` §2. Puro.
 *
 * La regla de reciprocidad vive aquí: en cada antena, lo que se usa de la malla y lo que se le ofrece tienen
 * SIEMPRE el mismo límite. Un solo número (`limite`), leído por los dos lados.
 */

import { repartirAnchoBanda } from "@/lib/malla/cristal/ancho-banda";
import type { EstadoConexion } from "@/lib/malla/internet/tipos";

export const ANTENAS = ["cable", "wifi", "halow", "bluetooth", "movil", "lora", "nfc"] as const;
export type Antena = (typeof ANTENAS)[number];
export type Gama = "baja" | "media" | "alta";

/** Antenas que solo llevan señalización, texto o localización: nunca navegación. */
const SOLO_SENAL: ReadonlySet<Antena> = new Set<Antena>(["lora", "nfc"]);

/** Capacidad prudente (kb/s) mientras no hay medida real de esa antena. */
export const CAPACIDAD_SIN_MEDIR: Readonly<Record<Antena, number>> = {
  cable: 50_000, wifi: 20_000, halow: 2_000, bluetooth: 300, movil: 10_000, lora: 0, nfc: 0,
};

/** Parte de la capacidad que la malla puede tocar: el resto queda para que el aparato vaya suelto. */
const PARTE_POR_GAMA: Readonly<Record<Gama, number>> = { baja: 0.4, media: 0.6, alta: 0.8 };

/** Gama del aparato por memoria y núcleos. Lo que no se sabe no se supone: cuenta como baja. */
export function gamaDeAparato(memoriaGb?: number | null, nucleos?: number | null): Gama {
  if (!memoriaGb || !nucleos) return "baja";
  if (memoriaGb >= 8 && nucleos >= 8) return "alta";
  return memoriaGb >= 4 && nucleos >= 4 ? "media" : "baja";
}

export interface EntradaLimite {
  antena: Antena;
  /** Capacidad medida, en kb/s. `null` = sin medir. */
  capacidadKbps: number | null;
  /** Límite escrito a mano para esta antena (en cada sentido: propio y malla), en kb/s. */
  manualKbps?: number | null;
  gama: Gama;
  /** 0..1, o `null` si no hay batería. */
  bateria: number | null;
  cargando: boolean;
  bateriaMin: number;
  /** El tráfico entra y sale por esta misma radio: cada byte ocupa el aire dos veces. */
  mismaRadio?: boolean;
}

export interface LimiteAntena {
  antena: Antena;
  /** Lo que ESTA neurona puede usar de la malla pública por esta antena. */
  propioKbps: number;
  /** Lo que esta neurona ofrece a la malla pública por esta antena. */
  mallaKbps: number;
  motivo: "ok" | "solo-senal" | "bateria" | "bateria-justa" | "manual" | "sin-capacidad";
}

export function limiteAntena(e: EntradaLimite): LimiteAntena {
  const igual = (kbps: number, motivo: LimiteAntena["motivo"]): LimiteAntena => {
    const n = Math.max(0, Math.floor(kbps));
    return { antena: e.antena, propioKbps: n, mallaKbps: n, motivo };
  };
  if (SOLO_SENAL.has(e.antena)) return igual(0, "solo-senal");
  const conBateria = e.bateria !== null && !e.cargando;
  if (conBateria && (e.bateria as number) < e.bateriaMin) return igual(0, "bateria");

  const medida = e.capacidadKbps;
  const capacidad = medida !== null && Number.isFinite(medida) && medida >= 0 ? medida : CAPACIDAD_SIN_MEDIR[e.antena];
  if (capacidad <= 0) return igual(0, "sin-capacidad");
  const util = (capacidad * PARTE_POR_GAMA[e.gama]) / (e.mismaRadio ? 2 : 1);
  let parte = util / 2;
  let motivo: LimiteAntena["motivo"] = "ok";
  if (conBateria && (e.bateria as number) < e.bateriaMin * 2) {
    parte /= 2;
    motivo = "bateria-justa";
  }
  const manual = e.manualKbps;
  if (typeof manual === "number" && Number.isFinite(manual) && manual >= 0 && manual < parte) return igual(manual, "manual");
  return igual(parte, motivo);
}

/* ───────────────────────── Internet que se aporta ───────────────────────── */

/** Permiso escrito a mano para prestar una conexión limitada. Sin él, no se presta. */
export interface PermisoLimitada {
  kbps: number;
  mbDia: number;
}

export type OfertaInternet =
  | { aporta: true; topeKbps: number | null; mbDia: number | null; motivo: "libre" | "limitada-con-permiso" }
  | { aporta: false; motivo: "apagado" | "sin-internet" | "limitada" | "desconocida" | "tope-dia" };

/** ¿Esta neurona presta su salida a internet a la malla pública AHORA? */
export function ofertaInternet(e: {
  activo: boolean;
  conInternet: boolean;
  conexion: EstadoConexion;
  permisoLimitada: PermisoLimitada | null;
  mbLimitadaHoy: number;
}): OfertaInternet {
  if (!e.activo) return { aporta: false, motivo: "apagado" };
  if (!e.conInternet) return { aporta: false, motivo: "sin-internet" };
  if (e.conexion === "no-limitada") return { aporta: true, topeKbps: null, mbDia: null, motivo: "libre" };
  if (e.conexion === "desconocida") return { aporta: false, motivo: "desconocida" };
  const p = e.permisoLimitada;
  if (!p || p.kbps <= 0 || p.mbDia <= 0) return { aporta: false, motivo: "limitada" };
  if (e.mbLimitadaHoy >= p.mbDia) return { aporta: false, motivo: "tope-dia" };
  return { aporta: true, topeKbps: p.kbps, mbDia: p.mbDia, motivo: "limitada-con-permiso" };
}

/* ───────────────────────── Repartos ───────────────────────── */

export interface UsuarioMalla {
  id: string;
  /** Con StarSeed OS (también es router de la malla) o invitado con Wi-Fi normal. */
  instalado: boolean;
  demandaKbps: number;
}

/** Reparte lo que una antena ofrece: quien también aporta pesa el doble; lo que uno no usa lo aprovecha otro. */
export function repartirEntreUsuarios(mallaKbps: number, usuarios: readonly UsuarioMalla[]): Record<string, number> {
  return repartirAnchoBanda(
    usuarios.map((u) => ({ id: u.id, prioridad: u.instalado ? 1 : 2, demandaKbps: Math.max(0, u.demandaKbps), enlaces: ["antena"] })),
    { antena: Math.max(0, mallaKbps) },
  );
}

/** Fracciona una demanda entre antenas en proporción a lo que cada una tiene libre. Nunca pasa de lo libre. */
export function repartirEntreAntenas(demandaKbps: number, libres: Readonly<Partial<Record<Antena, number>>>): Partial<Record<Antena, number>> {
  const utiles = (Object.entries(libres) as Array<[Antena, number]>).filter(([a, k]) => !SOLO_SENAL.has(a) && k > 0);
  const total = utiles.reduce((s, [, k]) => s + k, 0);
  const pide = Math.min(Math.max(0, demandaKbps), total);
  return total > 0 && pide > 0 ? Object.fromEntries(utiles.map(([a, k]) => [a, (pide * k) / total])) : {};
}
