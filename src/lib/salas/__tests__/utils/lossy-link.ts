/**
 * Enlace con pérdida, duplicados, reordenación y corrupción para pruebas de sincronía.
 * Perfiles basados en tools/chaos/profiles.json del proyecto coop-anything.
 */

import { SeededRNG } from "./seeded-rng";

export type LossProfile = "lan" | "good_wifi" | "bad_wifi" | "mobile_tether" | "transatlantic" | "hell";

interface ProfileConfig {
  latencyMs: number;
  jitterMs: number;
  lossRate: number;
  burstLossRate: number;
  duplicateRate: number;
  reorderRate: number;
  corruptionRate: number;
  bandwidthKbps: number;
}

const PROFILES: Record<LossProfile, ProfileConfig> = {
  lan: { latencyMs: 1, jitterMs: 0.5, lossRate: 0, burstLossRate: 0, duplicateRate: 0, reorderRate: 0, corruptionRate: 0, bandwidthKbps: 100000 },
  good_wifi: { latencyMs: 12, jitterMs: 3, lossRate: 0.005, burstLossRate: 0.01, duplicateRate: 0.001, reorderRate: 0.01, corruptionRate: 0, bandwidthKbps: 20000 },
  bad_wifi: { latencyMs: 35, jitterMs: 25, lossRate: 0.02, burstLossRate: 0.05, duplicateRate: 0.01, reorderRate: 0.05, corruptionRate: 0.001, bandwidthKbps: 5000 },
  mobile_tether: { latencyMs: 70, jitterMs: 30, lossRate: 0.01, burstLossRate: 0.03, duplicateRate: 0.005, reorderRate: 0.02, corruptionRate: 0.0005, bandwidthKbps: 2000 },
  transatlantic: { latencyMs: 90, jitterMs: 10, lossRate: 0, burstLossRate: 0, duplicateRate: 0, reorderRate: 0, corruptionRate: 0, bandwidthKbps: 10000 },
  hell: { latencyMs: 200, jitterMs: 150, lossRate: 0.08, burstLossRate: 0.15, duplicateRate: 0.1, reorderRate: 0.2, corruptionRate: 0.01, bandwidthKbps: 512 },
};

interface QueuedMessage {
  from: number;
  to: number;
  data: unknown;
  deliverAt: number;
  seq: number;
}

export class LossyLink {
  private profile: ProfileConfig;
  private rng: SeededRNG;
  private queues: Map<number, QueuedMessage[]> = new Map();
  private seqCounter = 0;
  private deliveredSeqs = new Set<number>();
  private stats = { sent: 0, dropped: 0, duplicated: 0, reordered: 0, corrupted: 0 };

  constructor(profile: LossProfile, rng: SeededRNG) {
    this.profile = PROFILES[profile];
    this.rng = rng;
  }

  send(from: number, messages: unknown[]): void {
    for (const data of messages) {
      this.seqCounter++;
      const seq = this.seqCounter;
      const latency = this.profile.latencyMs + this.rng.nextRange(-this.profile.jitterMs, this.profile.jitterMs);
      const deliverAt = Date.now() + Math.max(1, latency);

      if (this.rng.nextFloat() < this.profile.lossRate) {
        this.stats.dropped++;
        continue;
      }

      if (this.rng.nextFloat() < this.profile.burstLossRate && this.stats.dropped > 0) {
        this.stats.dropped++;
        continue;
      }

      let toDeliver: QueuedMessage[] = [{ from, to: 1 - from, data, deliverAt, seq }];

      if (this.rng.nextFloat() < this.profile.duplicateRate) {
        toDeliver.push({ from, to: 1 - from, data, deliverAt: deliverAt + 1, seq });
        this.stats.duplicated++;
      }

      if (this.rng.nextFloat() < this.profile.reorderRate) {
        const reorderDelay = this.rng.nextRange(1, 50);
        toDeliver[0].deliverAt += reorderDelay;
        this.stats.reordered++;
      }

      if (this.rng.nextFloat() < this.profile.corruptionRate) {
        toDeliver[0] = { ...toDeliver[0], data: { ...toDeliver[0].data as object, __corrupted: true } };
        this.stats.corrupted++;
      }

      for (const msg of toDeliver) {
        const queue = this.queues.get(msg.to) ?? [];
        queue.push(msg);
        this.queues.set(msg.to, queue);
      }
      this.stats.sent++;
    }
  }

  deliverAll(): Array<[number, unknown]> {
    const now = Date.now();
    const delivered: Array<[number, unknown]> = [];

    for (const [target, queue] of this.queues.entries()) {
      const remaining: QueuedMessage[] = [];
      for (const msg of queue) {
        if (msg.deliverAt <= now) {
          if (!this.deliveredSeqs.has(msg.seq)) {
            this.deliveredSeqs.add(msg.seq);
            delivered.push([target, msg.data]);
          }
        } else {
          remaining.push(msg);
        }
      }
      this.queues.set(target, remaining);
    }
    return delivered;
  }

  heal(): void {
    this.profile = PROFILES.lan;
  }

  quiescent(): boolean {
    for (const queue of this.queues.values()) {
      if (queue.length > 0) return false;
    }
    return true;
  }

  getStats() {
    return { ...this.stats };
  }
}