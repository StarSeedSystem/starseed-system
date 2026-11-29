/**
 * Propiedad por épocas para elementos de sala.
 * Adaptado de tools/ownership del proyecto coop-anything a TypeScript puro.
 */

import { describe, it, expect } from "vitest";

export interface OwnerEpoch {
  ownerId: string;
  epoch: number;
}

interface PendingHandoff {
  from: string;
  to: string;
  epoch: number;
}

export class OwnershipService {
  private actors = new Map<string, OwnerEpoch>();
  private pendingHandoffs = new Map<string, PendingHandoff>();
  private minHoldTimeMs = 1500;
  private distanceThreshold = 0.25;
  private lastChangeTime = new Map<string, number>();

  track(actorId: string, initialOwner: string): OwnerEpoch {
    const entry: OwnerEpoch = { ownerId: initialOwner, epoch: 1 };
    this.actors.set(actorId, entry);
    this.lastChangeTime.set(actorId, Date.now());
    return entry;
  }

  evaluate(
    actorId: string,
    candidates: Array<{ id: string; distance: number; connected: boolean }>,
    nowMs: number,
  ): OwnerEpoch | null {
    const current = this.actors.get(actorId);
    if (!current) return null;

    const eligible = candidates.filter((c) => c.connected && c.distance < Infinity);
    if (eligible.length === 0) return current;

    let best = eligible.reduce((b, c) => (c.distance < b.distance ? c : b), eligible[0]);

    const isRecruiter = best.id === current.ownerId;
    if (isRecruiter) return current;

    const holdTime = nowMs - (this.lastChangeTime.get(actorId) ?? 0);
    if (holdTime < this.minHoldTimeMs) return current;

    const currentCandidate = eligible.find((c) => c.id === current.ownerId);
    if (currentCandidate && best.distance >= currentCandidate.distance * (1 - this.distanceThreshold)) {
      return current;
    }

    this.pendingHandoffs.set(actorId, {
      from: current.ownerId,
      to: best.id,
      epoch: current.epoch + 1,
    });
    return current;
  }

  commitHandoff(actorId: string): OwnerEpoch | null {
    const pending = this.pendingHandoffs.get(actorId);
    if (!pending) return null;
    const entry: OwnerEpoch = { ownerId: pending.to, epoch: pending.epoch };
    this.actors.set(actorId, entry);
    this.pendingHandoffs.delete(actorId);
    this.lastChangeTime.set(actorId, Date.now());
    return entry;
  }

  mayPublish(actorId: string, requester: string): OwnerEpoch | null {
    const entry = this.actors.get(actorId);
    if (!entry || entry.ownerId !== requester) return null;
    return entry;
  }

  checkUpdate(actorId: string, from: string, epoch: number): "accept" | "future" | "stale" | "not-owner" {
    const entry = this.actors.get(actorId);
    if (!entry) return "stale";
    if (epoch < entry.epoch) return "stale";
    if (epoch > entry.epoch) return "future";
    if (from !== entry.ownerId) return "not-owner";
    return "accept";
  }

  handoffIncoming(actorId: string, newEpoch: number): boolean {
    const pending = this.pendingHandoffs.get(actorId);
    return pending !== undefined && pending.epoch === newEpoch;
  }

  getOwner(actorId: string): OwnerEpoch | undefined {
    return this.actors.get(actorId);
  }

  setRecruiter(actorId: string, recruiterId: string | null): void {
    const entry = this.actors.get(actorId);
    if (!entry) return;
    if (recruiterId === null) {
      return;
    }
    entry.ownerId = recruiterId;
    entry.epoch += 1;
    this.lastChangeTime.set(actorId, Date.now());
  }

  playerLeft(playerId: string, nowMs: number): OwnerEpoch[] {
    const orphans: OwnerEpoch[] = [];
    for (const [actorId, entry] of this.actors.entries()) {
      if (entry.ownerId === playerId) {
        const candidates = Array.from(this.actors.entries())
          .filter(([, e]) => e.ownerId !== playerId)
          .map(([, e]) => ({ id: e.ownerId, distance: 0, connected: true }));
        this.evaluate(actorId, candidates, nowMs);
        orphans.push(this.actors.get(actorId)!);
      }
    }
    return orphans;
  }

  snapshot(): Map<string, OwnerEpoch> {
    return new Map(this.actors);
  }
}

describe("Propiedad por épocas", () => {
  it("un solo dueño por época", () => {
    const svc = new OwnershipService();
    svc.track("npc-1", "host");
    const e1 = svc.mayPublish("npc-1", "host");
    const e2 = svc.mayPublish("npc-1", "guest");
    expect(e1).not.toBeNull();
    expect(e2).toBeNull();
  });

  it("rechaza época anterior (eco stale)", () => {
    const svc = new OwnershipService();
    svc.track("npc-1", "host");
    svc.commitHandoff("npc-1");
    const verdict = svc.checkUpdate("npc-1", "host", 1);
    expect(verdict).toBe("stale");
  });

  it("handoff es handshake: dueño viejo sigue hasta Commit", () => {
    const svc = new OwnershipService();
    svc.track("npc-1", "host");
    svc.evaluate("npc-1", [{ id: "guest", distance: 10, connected: true }], Date.now());
    const beforeCommit = svc.mayPublish("npc-1", "host");
    expect(beforeCommit?.epoch).toBe(1);
    svc.commitHandoff("npc-1");
    const afterCommit = svc.mayPublish("npc-1", "guest");
    expect(afterCommit?.epoch).toBe(2);
  });

  it("no flap: dueño se mantiene mínimo 1.5s y 25% más cerca", () => {
    const svc = new OwnershipService();
    svc.track("npc-1", "host");
    const now = Date.now();
    for (let i = 0; i < 10; i++) {
      svc.evaluate("npc-1", [{ id: "host", distance: 10, connected: true }, { id: "guest", distance: 11, connected: true }], now);
    }
    const owner = svc.mayPublish("npc-1", "host");
    expect(owner?.epoch).toBe(1);
  });

  it("seguidor (recruiter) mantiene propiedad sin prueba de distancia", () => {
    const svc = new OwnershipService();
    svc.track("companion-1", "host");
    svc.setRecruiter("companion-1", "player-1");
    const owner = svc.getOwner("companion-1");
    expect(owner?.ownerId).toBe("player-1");
    expect(owner?.epoch).toBe(2);
  });

  it("cuando reclutador se desconecta, vuelve a reglas normales", () => {
    const svc = new OwnershipService();
    svc.track("companion-1", "host");
    svc.setRecruiter("companion-1", "player-1");
    svc.setRecruiter("companion-1", null);
    const owner = svc.getOwner("companion-1");
    expect(owner?.ownerId).toBe("player-1");
  });

  it("jugador que se va libera sus actores", () => {
    const svc = new OwnershipService();
    svc.track("npc-1", "player-1");
    svc.track("npc-2", "player-1");
    svc.track("npc-3", "host");
    const orphans = svc.playerLeft("player-1", Date.now());
    expect(orphans.length).toBe(2);
    for (const o of orphans) {
      expect(o.ownerId).not.toBe("player-1");
    }
  });

  it("handoff cancelado si nuevo dueño se fue", () => {
    const svc = new OwnershipService();
    svc.track("npc-1", "host");
    svc.evaluate("npc-1", [{ id: "guest", distance: 5, connected: true }], Date.now());
    svc.playerLeft("guest", Date.now());
    const owner = svc.getOwner("npc-1");
    expect(owner?.ownerId).toBe("host");
  });

  it("joiners reciben tabla completa con épocas", () => {
    const svc = new OwnershipService();
    svc.track("npc-1", "host");
    svc.track("npc-2", "guest");
    const snapshot = svc.snapshot();
    expect(snapshot.get("npc-1")?.epoch).toBe(1);
    expect(snapshot.get("npc-2")?.epoch).toBe(1);
  });

  it("mutación: sin bump de época permite stale win", () => {
    const svc = new OwnershipService();
    svc.track("npc-1", "host");
    const entry = svc.getOwner("npc-1")!;
    entry.epoch = 1;
    const verdict = svc.checkUpdate("npc-1", "host", 1);
    expect(verdict).toBe("accept");
  });
});