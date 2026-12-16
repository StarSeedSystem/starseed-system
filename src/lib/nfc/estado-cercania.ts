// Estado único de «NFC y cercanía» (contrato: architecture/nfc-neuronas.md §9).
// Lo leen las cuatro puertas: centro de control, notificaciones, Señales y hub social.
// Módulo puro: sin red, disco ni Node. Cada función devuelve datos nuevos, nunca muta.

import type { RegistroEncuentro } from "./encuentros";
import type { ViaAcercar } from "./respaldo";

export const CLAVE_ESTADO_CERCANIA = "starseed.nfc.cercania.v1" as const;
export const CLAVE_ENCUENTROS = "starseed.nfc.encuentros.v1" as const;
export const MAX_ELEMENTOS = 50;

export const MODOS = ["recibir", "emitir", "ambos"] as const;
export type ModoCercania = (typeof MODOS)[number];

export interface VinculoCercania { id: string; neuronaId: string; via: ViaAcercar; desde: number; revocado: boolean; hasta?: number }
export interface PersonaCercana { neuronaId: string; nombre: string; via: ViaAcercar; vista: number }
export interface TarjetaRecibida { id: string; neuronaId: string; titulo: string; tipo: string; en: number }
export interface GrupoCercania { id: string; nombre: string; neuronaIds: string[]; en: number }

export interface EstadoCercania {
  version: 1;
  activo: boolean;
  modo: ModoCercania;
  vinculos: VinculoCercania[];
  conocidas: PersonaCercana[];
  tarjetas: TarjetaRecibida[];
  grupos: GrupoCercania[];
}

export function estadoPorDefecto(): EstadoCercania {
  return { version: 1, activo: true, modo: "ambos", vinculos: [], conocidas: [], tarjetas: [], grupos: [] };
}

const lista = <T>(x: unknown): T[] => (Array.isArray(x) ? (x as T[]) : []);

/** Lee el texto guardado; cualquier cosa rara devuelve el estado de fábrica. */
export function leerEstado(raw: string | null): EstadoCercania {
  if (!raw) return estadoPorDefecto();
  try {
    const x: unknown = JSON.parse(raw);
    if (!x || typeof x !== "object" || Array.isArray(x) || (x as { version?: unknown }).version !== 1) return estadoPorDefecto();
    const o = x as Partial<EstadoCercania>;
    const parseHasta = (v: unknown): number | undefined => {
      if (typeof v === "number" && Number.isFinite(v)) return v;
      return undefined;
    };
    const parseVinculos = (vinculos: unknown[]): VinculoCercania[] =>
      lista<VinculoCercania>(vinculos).map((v) => ({ ...v, hasta: parseHasta((v as Record<string, unknown>).hasta) }));
    return {
      version: 1,
      activo: o.activo !== false,
      modo: MODOS.includes(o.modo as ModoCercania) ? (o.modo as ModoCercania) : "ambos",
      vinculos: parseVinculos(o.vinculos ?? []),
      conocidas: lista<PersonaCercana>(o.conocidas),
      tarjetas: lista<TarjetaRecibida>(o.tarjetas),
      grupos: lista<GrupoCercania>(o.grupos),
    };
  } catch {
    return estadoPorDefecto();
  }
}

/** Lee el registro de encuentros que escribe la hoja «Cerca de ti». */
export function leerRegistroEncuentros(raw: string | null): RegistroEncuentro[] {
  try {
    const x: unknown = JSON.parse(raw ?? "[]");
    return Array.isArray(x) ? (x as RegistroEncuentro[]) : [];
  } catch {
    return [];
  }
}

export const alternarActivo = (e: EstadoCercania): EstadoCercania => ({ ...e, activo: !e.activo });
export const cambiarModo = (e: EstadoCercania, modo: ModoCercania): EstadoCercania =>
  MODOS.includes(modo) ? { ...e, modo } : e;

/** Añade al principio, sin repetir la clave, con tope. */
function poner<T>(xs: readonly T[], nuevo: T, clave: (t: T) => string): T[] {
  return [nuevo, ...xs.filter((x) => clave(x) !== clave(nuevo))].slice(0, MAX_ELEMENTOS);
}

export const anadirVinculo = (e: EstadoCercania, v: Omit<VinculoCercania, "revocado">): EstadoCercania =>
  ({ ...e, vinculos: poner(e.vinculos, { ...v, revocado: false }, (x) => x.id) });
export const revocarVinculo = (e: EstadoCercania, id: string): EstadoCercania =>
  ({ ...e, vinculos: e.vinculos.map((v) => (v.id === id ? { ...v, revocado: true } : v)) });
export const vinculosActivos = (e: EstadoCercania): VinculoCercania[] => e.vinculos.filter((v) => !v.revocado);

export const anadirConocida = (e: EstadoCercania, p: PersonaCercana): EstadoCercania =>
  ({ ...e, conocidas: poner(e.conocidas, p, (x) => x.neuronaId) });
export const anadirTarjeta = (e: EstadoCercania, t: TarjetaRecibida): EstadoCercania =>
  ({ ...e, tarjetas: poner(e.tarjetas, t, (x) => x.id) });
export const anadirGrupo = (e: EstadoCercania, g: GrupoCercania): EstadoCercania =>
  ({ ...e, grupos: poner(e.grupos, g, (x) => x.id) });

/** Encuentros con ofertas sin hacer: lo que el Centro de notificaciones enseña con sus botones. */
export function encuentrosPendientes(registro: readonly RegistroEncuentro[]): RegistroEncuentro[] {
  return registro.filter((r) => r.ofrecidas.some((a) => !r.hechas.includes(a)));
}

/** Frase corta del mosaico del centro de control. */
export function resumenCercania(e: EstadoCercania, registro: readonly RegistroEncuentro[]): string {
  if (!e.activo) return "Apagado";
  const n = vinculosActivos(e).length;
  const p = encuentrosPendientes(registro).length;
  const partes = [`${n} vínculo${n === 1 ? "" : "s"}`];
  if (p > 0) partes.push(`${p} pendiente${p === 1 ? "" : "s"}`);
  return partes.join(" · ");
}

/**
 * Un vínculo está vigente si no está revocado y (no tiene fecha límite o no ha expirado).
 */
export const vinculoVigente = (v: VinculoCercania, ahora: number): boolean =>
  !v.revocado && (v.hasta === undefined || ahora < v.hasta);

/**
 * Devuelve todos los vínculos activos y nocaducados.
 */
export function vinculosVigentes(e: EstadoCercania, ahora: number): VinculoCercania[] {
  return e.vinculos.filter((v) => vinculoVigente(v, ahora));
}

/**
 * Marca como revocado los vínculos cuya fecha límite ha expirado.
 * Devuelve el nuevo estado y la lista de vínculos que caducaron en esta llamada.
 * Es idempotente: no repite vínculos ya revocados.
 */
export function caducarVinculos(e: EstadoCercania, ahora: number): { estado: EstadoCercania; caducados: VinculoCercania[] } {
  const caducados: VinculoCercania[] = [];
  const vinculos = e.vinculos.map((v) => {
    if (!v.revocado && v.hasta !== undefined && ahora >= v.hasta) {
      caducados.push(v);
      return { ...v, revocado: true };
    }
    return v;
  });
  return { estado: { ...e, vinculos }, caducados };
}

/**
 * Extiende (o elimina) la fecha límite de un vínculo existente.
 * Si hasta es undefined, elimina la caducidad. Si el id no existe, devuelve el estado sin cambios.
 */
export function extenderVinculo(e: EstadoCercania, id: string, nuevoHasta: number | undefined): EstadoCercania {
  const idx = e.vinculos.findIndex((v) => v.id === id);
  if (idx === -1) return e;
  const v = e.vinculos[idx];
  if (v.hasta === nuevoHasta) return e;
  return {
    ...e,
    vinculos: e.vinculos.map((v, i) => (i === idx ? { ...v, hasta: nuevoHasta } : v)),
  };
}