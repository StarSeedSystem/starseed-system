import type { Contadores } from './contadores';
import { MB } from './contadores';
import type { Audiencia } from './tipos';

type AudienciaUnion = 'mi-cuenta' | 'entidad' | 'publico';

export type PorAparato = Record<string, Contadores>;

function fusionarContadores(local: Contadores, remoto: Contadores): Contadores {
  if (remoto.dia > local.dia) {
    return remoto;
  }
  if (local.dia > remoto.dia) {
    return local;
  }
  const bytesDia: Record<AudienciaUnion, number> = {
    'mi-cuenta': Math.max(local.bytesDia['mi-cuenta'] ?? 0, remoto.bytesDia['mi-cuenta'] ?? 0),
    entidad: Math.max(local.bytesDia.entidad ?? 0, remoto.bytesDia.entidad ?? 0),
    publico: Math.max(local.bytesDia.publico ?? 0, remoto.bytesDia.publico ?? 0),
  };
  const bytesMes: Record<AudienciaUnion, number> = {
    'mi-cuenta': Math.max(local.bytesMes['mi-cuenta'] ?? 0, remoto.bytesMes['mi-cuenta'] ?? 0),
    entidad: Math.max(local.bytesMes.entidad ?? 0, remoto.bytesMes.entidad ?? 0),
    publico: Math.max(local.bytesMes.publico ?? 0, remoto.bytesMes.publico ?? 0),
  };
  return {
    dia: local.dia,
    mes: local.mes,
    bytesDia,
    bytesMes,
  };
}

export function fusionarPorAparato(local: PorAparato, remoto: PorAparato): PorAparato {
  const result: PorAparato = { ...local };
  for (const [id, contadores] of Object.entries(remoto)) {
    if (id in result) {
      result[id] = fusionarContadores(result[id], contadores);
    } else {
      result[id] = contadores;
    }
  }
  return result;
}

export function totalDelDia(m: PorAparato, dia: string): Record<Audiencia, number> {
  const result: Record<AudienciaUnion, number> = { 'mi-cuenta': 0, entidad: 0, publico: 0 };
  for (const c of Object.values(m)) {
    if (c.dia === dia) {
      result['mi-cuenta'] += c.bytesDia['mi-cuenta'] ?? 0;
      result.entidad += c.bytesDia.entidad ?? 0;
      result.publico += c.bytesDia.publico ?? 0;
    }
  }
  return result;
}

export function totalDelMes(m: PorAparato, mes: string): Record<Audiencia, number> {
  const result: Record<AudienciaUnion, number> = { 'mi-cuenta': 0, entidad: 0, publico: 0 };
  for (const c of Object.values(m)) {
    if (c.mes === mes) {
      result['mi-cuenta'] += c.bytesMes['mi-cuenta'] ?? 0;
      result.entidad += c.bytesMes.entidad ?? 0;
      result.publico += c.bytesMes.publico ?? 0;
    }
  }
  return result;
}

export function restanteMb(topeMb: number, m: PorAparato, dia: string, audiencia: Audiencia): number {
  const totalUsado = totalDelDia(m, dia)[audiencia];
  const restante = topeMb - (totalUsado / MB);
  return Math.max(0, restante);
}

const MAX_APARETOS = 32;

interface ContadoresValido {
  dia: string;
  mes: string;
  bytesDia: Record<string, number>;
  bytesMes: Record<string, number>;
}

function esAparatoValido(v: unknown): v is Contadores {
  if (typeof v !== 'object' || v === null) return false;
  const c = v as ContadoresValido;
  if (typeof c.dia !== 'string' || typeof c.mes !== 'string') return false;
  if (typeof c.bytesDia !== 'object' || c.bytesDia === null) return false;
  if (typeof c.bytesMes !== 'object' || c.bytesMes === null) return false;
  const audiencias: AudienciaUnion[] = ['mi-cuenta', 'entidad', 'publico'];
  for (const a of audiencias) {
    const bd = c.bytesDia[a];
    const bm = c.bytesMes[a];
    if (typeof bd !== 'number' || typeof bm !== 'number') return false;
    if (!Number.isFinite(bd) || !Number.isFinite(bm)) return false;
    if (bd < 0 || bm < 0) return false;
  }
  return true;
}

export function sanearPorAparato(x: unknown): PorAparato {
  if (typeof x !== 'object' || x === null) return {};
  const entradas = Object.entries(x);
  const validas: [string, Contadores][] = [];
  for (const [id, v] of entradas) {
    if (esAparatoValido(v)) {
      validas.push([id, v]);
    }
  }
  const resultado: PorAparato = {};
  for (const [id, c] of validas.slice(0, MAX_APARETOS)) {
    resultado[id] = c;
  }
  return resultado;
}