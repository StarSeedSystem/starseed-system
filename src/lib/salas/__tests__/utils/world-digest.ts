/**
 * Digest de estado mundial con buckets para detectar divergencias.
 * Basado en tools/flight: hash por (clave, valor), 256 buckets por key mod 256.
 */

import { EstadoSala, ElementoSala } from "../sincronia-sala";

function hashString(str: string): number {
  let h = 0;
  for (let i = 0; i < str.length; i++) {
    h = Math.imul(31, h) + str.charCodeAt(i);
    h |= 0;
  }
  return h >>> 0;
}

function hashValue(value: unknown): number {
  return hashString(JSON.stringify(value));
}

function hashElement(el: ElementoSala): number {
  return hashString(`${el.id}:${el.tipo}:${el.actualizadoEn}:${el.porDispositivo}:${el.borrado ?? false}:${hashValue(el.datos)}`);
}

export class WorldDigest {
  private static readonly BUCKETS = 256;
  private bucketSums: number[];

  constructor() {
    this.bucketSums = new Array(WorldDigest.BUCKETS).fill(0);
  }

  computeDigest(state: EstadoSala): number[] {
    const sums = new Array(WorldDigest.BUCKETS).fill(0);
    for (const el of Object.values(state.elementos ?? {})) {
      const h = hashElement(el);
      const bucket = h % WorldDigest.BUCKETS;
      sums[bucket] = (sums[bucket] + h) >>> 0;
    }
    return sums;
  }

  allEqual(states: EstadoSala[]): boolean {
    if (states.length < 2) return true;
    const firstDigest = this.computeDigest(states[0]);
    for (let i = 1; i < states.length; i++) {
      const digest = this.computeDigest(states[i]);
      for (let b = 0; b < WorldDigest.BUCKETS; b++) {
        if (digest[b] !== firstDigest[b]) return false;
      }
    }
    return true;
  }

  findDivergingKeys(states: EstadoSala[]): Map<string, { machine: number; valueHash: number }[]> {
    const keyHashes = new Map<string, Map<number, number>>();

    for (let i = 0; i < states.length; i++) {
      for (const el of Object.values(states[i].elementos ?? {})) {
        const h = hashElement(el);
        const machineMap = keyHashes.get(el.id) ?? new Map();
        machineMap.set(i, h);
        keyHashes.set(el.id, machineMap);
      }
    }

    const diverging = new Map<string, { machine: number; valueHash: number }[]>();
    for (const [key, machineMap] of keyHashes.entries()) {
      const hashes = Array.from(machineMap.values());
      if (new Set(hashes).size > 1) {
        const entries: { machine: number; valueHash: number }[] = [];
        for (const [machine, h] of machineMap.entries()) {
          entries.push({ machine, valueHash: h });
        }
        diverging.set(key, entries);
      }
    }
    return diverging;
  }

  countDoubleApplies(states: EstadoSala[]): number {
    let count = 0;
    for (const state of states) {
      const seen = new Set<string>();
      for (const el of Object.values(state.elementos ?? {})) {
        const key = `${el.id}:${el.actualizadoEn}:${el.porDispositivo}`;
        if (seen.has(key)) count++;
        seen.add(key);
      }
    }
    return count;
  }

  countStaleApplies(states: EstadoSala[]): number {
    let count = 0;
    for (let i = 0; i < states.length; i++) {
      for (let j = i + 1; j < states.length; j++) {
        const a = states[i];
        const b = states[j];
        for (const [id, elA] of Object.entries(a.elementos ?? {})) {
          const elB = b.elementos?.[id];
          if (elB && elA.actualizadoEn < elB.actualizadoEn && elA.porDispositivo === elB.porDispositivo) {
            count++;
          }
        }
      }
    }
    return count;
  }

  countOwnershipConflicts(states: EstadoSala[]): number {
    let count = 0;
    for (let i = 0; i < states.length; i++) {
      for (let j = i + 1; j < states.length; j++) {
        const a = states[i];
        const b = states[j];
        for (const [id, elA] of Object.entries(a.elementos ?? {})) {
          const elB = b.elementos?.[id];
          if (elB && elA.porDispositivo !== elB.porDispositivo && elA.actualizadoEn === elB.actualizadoEn) {
            count++;
          }
        }
      }
    }
    return count;
  }

  countRepairs(states: EstadoSala[]): number {
    return this.findDivergingKeys(states).size;
  }
}