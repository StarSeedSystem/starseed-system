/**
 * internet-gratuito/limites-antena — cuántos kb/s da y usa cada antena en la malla pública (INT1222).
 * Contrato: `architecture/internet-gratuito-malla-1222.md` §2. Puro.
 *
 * La regla de reciprocidad vive aquí: en cada antena, lo que se usa de la malla y lo que se le ofrece tienen
 * SIEMPRE el mismo límite. Un solo número (`limite`), leído por los dos lados. Única excepción: con la batería baja no se
 * ofrece nada, pero no se deja sin internet a quien la tiene baja (INT1222-Y).
 */

import type { EstadoConexion } from "@/lib/malla/internet/tipos";
import type { Cuenta, Periodo } from "./datos-moviles";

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

/** Sin cargador y por debajo de la reserva: no presta. */
export const bateriaBaja = (e: Pick<EntradaLimite, "bateria" | "cargando" | "bateriaMin">): boolean => !e.cargando && e.bateria !== null && e.bateria < e.bateriaMin;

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
  const aMano = typeof manual === "number" && Number.isFinite(manual) && manual >= 0 && manual < parte;
  const l = igual(aMano ? manual : parte, aMano ? "manual" : motivo);
  return bateriaBaja(e) ? { ...l, mallaKbps: 0, motivo: "bateria" } : l;
}

/* ───────────────────────── Internet que se aporta ───────────────────────── */

/** Permiso escrito a mano para prestar una conexión limitada. Sin él, no se presta. */
export interface PermisoLimitada {
  kbps: number;
  /** Al llegar a estos MB… */
  mb: number;
  /** …en un día, o en un mes desde el día 1… */
  cada: Periodo;
  /** …contando lo que se comparte, todo StarSeed OS o el teléfono entero… */
  cuenta: Cuenta;
  /** …se deja de compartir hasta el periodo siguiente, o se apaga el internet gratuito. */
  alLlegar: "parar" | "apagar";
}

export type OfertaInternet =
  | { aporta: true; topeKbps: number | null; motivo: "libre" | "limitada-con-permiso" }
  | { aporta: false; motivo: "apagado" | "sin-internet" | "bateria" | "limitada" | "desconocida" | "tope-dia" | "tope-mes" };

/** ¿Esta neurona presta su salida a internet a la malla pública AHORA? */
export function ofertaInternet(e: {
  activo: boolean;
  conInternet: boolean;
  bateriaBaja?: boolean;
  conexion: EstadoConexion;
  permisoLimitada: PermisoLimitada | null;
  /** Lo gastado de lo que cuenta ese permiso. */
  mbGastados: number;
}): OfertaInternet {
  if (!e.activo) return { aporta: false, motivo: "apagado" };
  if (!e.conInternet) return { aporta: false, motivo: "sin-internet" };
  if (e.bateriaBaja) return { aporta: false, motivo: "bateria" };
  if (e.conexion === "no-limitada") return { aporta: true, topeKbps: null, motivo: "libre" };
  if (e.conexion === "desconocida") return { aporta: false, motivo: "desconocida" };
  const p = e.permisoLimitada;
  if (!p || p.kbps <= 0 || p.mb <= 0) return { aporta: false, motivo: "limitada" };
  if (e.mbGastados >= p.mb) return { aporta: false, motivo: p.cada === "mes" ? "tope-mes" : "tope-dia" };
  return { aporta: true, topeKbps: p.kbps, motivo: "limitada-con-permiso" };
}
