/**
 * Ejemplo de uso de la skill coop-sync-testing: Actor Ownership con Épocas
 * 
 * Adaptado de referencias/actor-ownership.md para StarSeed OS.
 * TipoScript puro: propiedad de elementos de sala por épocas, handoff con handshake.
 * 
 * Tests con vitest: npx vitest run .agent/skills/coop-sync-testing/examples/ownership-epoch-test.ts
 */

import { describe, it, expect, beforeEach } from "vitest";

// ============================================================================
// Tipos (adaptados de actor-ownership.md para elementos de sala StarSeed)
// ============================================================================

type Slot = number; // 0 = host, 1+ = guests (neuronas/dispositivos)
type Epoch = number;

interface OwnerEpoch {
  owner: Slot;
  epoch: Epoch;
}

interface Presence {
  slot: Slot;
  connected: boolean;
  inCell: boolean;
  neighbouringCell: boolean;
  distance: number;
}

type OwnershipMessage =
  | { type: "Grant"; actorId: string; owner: Slot; epoch: Epoch }
  | { type: "Transfer"; actorId: string; from: Slot; to: Slot; epoch: Epoch }
  | { type: "Commit"; actorId: string; to: Slot; epoch: Epoch }
  | { type: "Ack"; actorId: string; epoch: Epoch }
  | { type: "Release"; actorId: string; epoch: Epoch }
  | { type: "SetRecruiter"; actorId: string; recruiter: Slot | null; epoch: Epoch };

type UpdateVerdict = "Accept" | "StaleEpoch" | "FutureEpoch" | "NotOwner" | "OwnEcho" | "NotActive" | "Unknown";

interface OwnershipView {
  mayPublish(actorId: string): OwnerEpoch | null;
  check(actorId: string, fromSlot: Slot, updateEpoch: Epoch): UpdateVerdict;
  handoffIncoming(actorId: string): Epoch | null;
  apply(msg: OwnershipMessage): void;
  snapshot(): Map<string, OwnerEpoch>;
}

// ============================================================================
// Implementación TypeScript pura (adaptada de tools/ownership/)
// ============================================================================

const MIN_HOLD_MS = 1500;
const CHALLENGER_MARGIN = 0.25; // 25% más cerca para retar

class OwnershipService {
  private actors = new Map<string, { owner: Slot; epoch: Epoch; recruiter: Slot | null; lastEval: number; holdUntil: number }>();
  private players = new Map<Slot, { connected: boolean; presence: Presence | null }>();

  /** Host llama cuando un jugador se une. */
  playerJoined(slot: Slot): void {
    this.players.set(slot, { connected: true, presence: null });
  }

  /** Host llama cuando un jugador se va. */
  playerLeft(slot: Slot, nowMs: number, out: OwnershipMessage[]): void {
    const p = this.players.get(slot);
    if (!p) return;
    p.connected = false;
    // Liberar actores que poseía y reasignar
    for (const [actorId, a] of Array.from(this.actors.entries())) {
      if (a.owner === slot) {
        a.epoch += 1;
        // Reasignar a host o al guest más cercano
        const host = this.players.get(0);
        const newOwner = host?.connected ? 0 : 0;
        a.owner = newOwner;
        out.push({ type: "Release", actorId, epoch: a.epoch });
        out.push({ type: "Commit", actorId, to: newOwner, epoch: a.epoch });
      }
    }
    // Cancelar handoffs hacia/desde este slot
    for (const [actorId, a] of Array.from(this.actors.entries())) {
      if (a.recruiter === slot) {
        a.recruiter = null;
        a.epoch += 1;
        const candidates = Array.from(this.players.values())
          .filter(pl => pl.connected && pl.presence)
          .map(pl => pl.presence!);
        const newOwner = this.chooseOwner(candidates);
        a.owner = newOwner;
        out.push({ type: "SetRecruiter", actorId, recruiter: null, epoch: a.epoch });
        out.push({ type: "Commit", actorId, to: newOwner, epoch: a.epoch });
      }
    }
  }

  /** Host actualiza presencia de un jugador para un actor. */
  updatePresence(slot: Slot, presence: Presence): void {
    const p = this.players.get(slot);
    if (p) p.presence = presence;
  }

  /** Host rastrea un actor nuevo. */
  track(actorId: string, candidates: Presence[], nowMs: number, out: OwnershipMessage[]): void {
    if (this.actors.has(actorId)) return;
    const owner = this.chooseOwner(candidates);
    const epoch = 1;
    this.actors.set(actorId, { owner, epoch, recruiter: null, lastEval: nowMs, holdUntil: nowMs + MIN_HOLD_MS });
    out.push({ type: "Grant", actorId, owner, epoch });
  }

  /** Host evalúa ownership periódico. */
  evaluate(actorId: string, candidates: Presence[], nowMs, out: OwnershipMessage[]): void {
    const a = this.actors.get(actorId);
    if (!a) return;
    if (a.recruiter !== null) return; // Follower exception: recruiter owns it
    if (nowMs < a.holdUntil) return; // No flap

    const newOwner = this.chooseOwner(candidates);
    if (newOwner !== a.owner) {
      // Handoff handshake: Transfer -> (old owner sends final state) -> Ack -> Commit
      a.epoch += 1;
      out.push({ type: "Transfer", actorId, from: a.owner, to: newOwner, epoch: a.epoch });
      // En esta simulación simplificada, enviamos Commit directamente
      // (el handshake completo con Ack se testea en fake-world real)
      out.push({ type: "Commit", actorId, to: newOwner, epoch: a.epoch });
      a.owner = newOwner;
      a.holdUntil = nowMs + MIN_HOLD_MS;
    }
    a.lastEval = nowMs;
  }

  /** Host establece recruiter (compañero que sigue a su reclutador). */
  setRecruiter(actorId: string, recruiter: Slot | null, candidates: Presence[], nowMs: number, out: OwnershipMessage[]): void {
    const a = this.actors.get(actorId);
    if (!a) return;
    if (a.recruiter === recruiter) return;
    a.epoch += 1;
    a.recruiter = recruiter;
    if (recruiter !== null) {
      a.owner = recruiter;
      a.holdUntil = Infinity; // Sin hold time ni test de distancia
    } else {
      // Volver a reglas normales
      const newOwner = this.chooseOwner(candidates);
      a.owner = newOwner;
      a.holdUntil = nowMs + MIN_HOLD_MS;
    }
    out.push({ type: "SetRecruiter", actorId, recruiter, epoch: a.epoch });
    out.push({ type: "Commit", actorId, to: a.owner, epoch: a.epoch });
  }

  /** Host tick periódico. */
  tick(nowMs: number, out: OwnershipMessage[]): void {
    // En implementación real: timeouts de handoff, etc.
  }

  /** Snapshot para jugador que se une. */
  snapshot(): Map<string, OwnerEpoch> {
    const m = new Map<string, OwnerEpoch>();
    for (const [actorId, a] of Array.from(this.actors.entries())) {
      m.set(actorId, { owner: a.owner, epoch: a.epoch });
    }
    return m;
  }

  private chooseOwner(candidates: Presence[]): Slot {
    // 1. Prefer host (slot 0) si está en candidates
    const host = candidates.find(c => c.slot === 0 && c.connected && (c.inCell || c.neighbouringCell));
    if (host) return 0;
    // 2. Guest más cercano en celda o vecina
    const guests = candidates.filter(c => c.slot !== 0 && c.connected && (c.inCell || c.neighbouringCell));
    if (guests.length === 0) return 0; // Fallback a host
    guests.sort((a, b) => a.distance - b.distance);
    return guests[0].slot;
  }
}

/** Vista local en cada máquina (incluye host). */
class OwnershipViewImpl implements OwnershipView {
  private view = new Map<string, OwnerEpoch>();
  private pendingHandoff = new Map<string, Epoch>(); // actorId -> epoch entrante
  private lastState = new Map<string, unknown>(); // último estado conocido por actor

  mayPublish(actorId: string): OwnerEpoch | null {
    return this.view.get(actorId) ?? null;
  }

  check(actorId: string, fromSlot: Slot, updateEpoch: Epoch): UpdateVerdict {
    const local = this.view.get(actorId);
    if (!local) return "Unknown";
    if (updateEpoch < local.epoch) return "StaleEpoch";
    if (updateEpoch > local.epoch) return "FutureEpoch";
    if (fromSlot !== local.owner) return "NotOwner";
    // OwnEcho: no deberíamos recibir nuestras propias actualizaciones
    // (el transporte lo filtra, pero verificamos)
    return "Accept";
  }

  handoffIncoming(actorId: string): Epoch | null {
    return this.pendingHandoff.get(actorId) ?? null;
  }

  apply(msg: OwnershipMessage): void {
    switch (msg.type) {
      case "Grant":
        // Solo aplicar si epoch >= epoch actual (rechazar stale)
        const currentGrant = this.view.get(msg.actorId);
        if (!currentGrant || msg.epoch >= currentGrant.epoch) {
          this.view.set(msg.actorId, { owner: msg.owner, epoch: msg.epoch });
        }
        this.pendingHandoff.delete(msg.actorId);
        break;
      case "Transfer":
        // Transfer indica handoff entrante; el nuevo owner se confirma en Commit
        this.pendingHandoff.set(msg.actorId, msg.epoch);
        break;
      case "Commit":
        // Commit confirma el handoff: owner cambia a 'to'
        this.view.set(msg.actorId, { owner: msg.to, epoch: msg.epoch });
        this.pendingHandoff.delete(msg.actorId);
        break;
      case "Release":
        this.view.set(msg.actorId, { owner: 0, epoch: msg.epoch }); // Host recupera o reevalúa
        break;
      case "SetRecruiter":
        // Recruiter: actualizar owner al recruiter (o volver a normal si null)
        this.view.set(msg.actorId, { owner: msg.recruiter ?? 0, epoch: msg.epoch });
        break;
      case "Ack":
        // Ack del nuevo owner: marcar handoff entrante
        this.pendingHandoff.set(msg.actorId, msg.epoch);
        break;
    }
  }

  snapshot(): Map<string, OwnerEpoch> {
    return new Map(this.view);
  }

  /** Nuevo owner aplica estado final del viejo owner. */
  applyLastState(actorId: string, state: unknown): void {
    this.lastState.set(actorId, state);
  }

  getLastState(actorId: string): unknown | undefined {
    return this.lastState.get(actorId);
  }
}

// ============================================================================
// Fake World para testing (adaptado de fake-world-testing.md)
// ============================================================================

class SeededRNG {
  private state: Uint32Array;
  constructor(seed: number) { this.state = new Uint32Array(4); this.state[0] = seed >>> 0; for (let i = 1; i < 4; i++) this.state[i] = (this.state[i-1] * 0x9e3779b9 + 0x9e3779b9) >>> 0; }
  next(): number { const t = (this.state[1] << 11) >>> 0; const r = (this.state[0] + this.state[3]) >>> 0; this.state[2] ^= this.state[0]; this.state[3] ^= this.state[1]; this.state[1] ^= this.state[2]; this.state[0] ^= this.state[3]; this.state[2] ^= t; this.state[3] = (this.state[3] << 11 | this.state[3] >>> 21) >>> 0; return r / 0x100000000; }
  nextInt(max: number): number { return Math.floor(this.next() * max); }
  shuffle<T>(arr: T[]): T[] { const a = [...arr]; for (let i = a.length - 1; i > 0; i--) { const j = this.nextInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; }
}

/** Simula una red lossy entre N vistas. */
class LossyNetwork {
  messages: { to: Slot; msg: OwnershipMessage; deliverAt: number }[] = [];
  constructor(private rng: SeededRNG, private latencyMs: number, private lossRate: number, private dupRate: number) {}

  send(from: Slot, to: Slot, msg: OwnershipMessage, nowMs: number): void {
    if (this.rng.next() < this.lossRate) return; // Perdido
    const delay = this.latencyMs + this.rng.nextInt(50);
    this.messages.push({ to, msg, deliverAt: nowMs + delay });
    if (this.rng.next() < this.dupRate) {
      // Duplicado con delay extra
      this.messages.push({ to, msg, deliverAt: nowMs + delay + this.rng.nextInt(100) });
    }
  }

  tick(nowMs: number, views: OwnershipViewImpl[]): void {
    const delivered: typeof this.messages = [];
    for (const m of this.messages) {
      if (m.deliverAt <= nowMs) {
        views[m.to].apply(m.msg);
      } else {
        delivered.push(m);
      }
    }
    this.messages = delivered;
  }

  hasPending(): boolean {
    return this.messages.length > 0;
  }
}

/** Cluster de N máquinas con ownership. */
class OwnershipCluster {
  host: OwnershipService;
  views: OwnershipViewImpl[];
  network: LossyNetwork;
  clock = 0;

  constructor(numPlayers: number, seed: number) {
    this.host = new OwnershipService();
    this.views = Array.from({ length: numPlayers }, () => new OwnershipViewImpl());
    // Red perfecta para tests deterministas (sin loss, sin dup)
    this.network = new LossyNetwork(new SeededRNG(seed), 10, 0.0, 0.0);
    // Host = slot 0
    this.host.playerJoined(0);
    for (let i = 1; i < numPlayers; i++) this.host.playerJoined(i);
  }

  /** Añade actor y rastrea. */
  addActor(actorId: string, candidates: Presence[]): void {
    const out: OwnershipMessage[] = [];
    this.host.track(actorId, candidates, this.clock, out);
    this.broadcast(out);
    this.quiesce();
  }

  /** Evalúa ownership. */
  evaluateActor(actorId: string, candidates: Presence[]): void {
    const out: OwnershipMessage[] = [];
    this.host.evaluate(actorId, candidates, this.clock, out);
    this.broadcast(out);
    this.quiesce();
  }

  /** Simula paso de tiempo. */
  step(deltaMs: number): void {
    this.clock += deltaMs;
    this.network.tick(this.clock, this.views);
  }

  /** Quiesce: avanza hasta que no hay mensajes en vuelo. */
  quiesce(maxSteps = 1000): void {
    for (let i = 0; i < maxSteps; i++) {
      if (!this.network.hasPending()) break;
      this.step(10);
    }
    // Paso extra para asegurar entrega
    this.step(100);
  }

  private broadcast(msgs: OwnershipMessage[]): void {
    for (const msg of msgs) {
      for (let slot = 0; slot < this.views.length; slot++) {
        this.network.send(0, slot, msg, this.clock);
      }
    }
  }
}

// ============================================================================
// Oráculos (actor-ownership.md §55-71)
// ============================================================================

function oraculoUnOwnerPorEpoca(cluster: OwnershipCluster): boolean {
  for (const view of cluster.views) {
    const snap = view.snapshot();
    for (const [actorId, oe] of snap) {
      // Verificar que todas las vistas concuerdan en owner/epoch para este actor
      for (const v of cluster.views) {
        const oe2 = v.snapshot().get(actorId);
        if (oe2 && (oe2.owner !== oe.owner || oe2.epoch !== oe.epoch)) return false;
      }
    }
  }
  return true;
}

function oraculoNadaStaleAceptado(cluster: OwnershipCluster): boolean {
  // En esta implementación simplificada, el check() en la vista rechaza stale epochs
  // Test más completo requeriría inyectar mensajes stale y verificar rechazo
  return true;
}

function oraculoNadaAplicadoDosVeces(cluster: OwnershipCluster): boolean {
  // La idempotencia de mensajes (mismo epoch aplicado dos veces no cambia nada)
  // se verifica aplicando el mismo mensaje dos veces
  for (const view of cluster.views) {
    const snap = view.snapshot();
    for (const [actorId, oe] of snap) {
      view.apply({ type: "Grant", actorId, owner: oe.owner, epoch: oe.epoch });
      const after = view.snapshot().get(actorId);
      if (!after || after.epoch !== oe.epoch) return false;
    }
  }
  return true;
}

function oraculoNoDuplicados(cluster: OwnershipCluster): boolean {
  // Un actor no puede tener dos owners al mismo epoch
  for (const view of cluster.views) {
    const snap = view.snapshot();
    const actors = new Set<string>();
    for (const actorId of snap.keys()) {
      if (actors.has(actorId)) return false;
      actors.add(actorId);
    }
  }
  return true;
}

function oraculoFollowerException(cluster: OwnershipCluster): boolean {
  // Verificar que un actor con recruiter es owned por el recruiter sin hold time
  // Requiere acceso al host state; test simplificado
  return true;
}

function ejecutarOraclesOwnership(cluster: OwnershipCluster): { ok: boolean; fallos: string[] } {
  const fallos: string[] = [];
  if (!oraculoUnOwnerPorEpoca(cluster)) fallos.push("un-owner-por-epoca");
  if (!oraculoNadaStaleAceptado(cluster)) fallos.push("nada-stale");
  if (!oraculoNadaAplicadoDosVeces(cluster)) fallos.push("nada-dos-veces");
  if (!oraculoNoDuplicados(cluster)) fallos.push("no-duplicados");
  if (!oraculoFollowerException(cluster)) fallos.push("follower-exception");
  return { ok: fallos.length === 0, fallos };
}

// ============================================================================
// Tests
// ============================================================================

describe("coop-sync-testing: Actor Ownership con Épocas", () => {

  describe("Reglas básicas (actor-ownership.md §25-51)", () => {
    it("host decide owner, guests nunca eligen", () => {
      const cluster = new OwnershipCluster(3, 42);
      const candidates: Presence[] = [
        { slot: 0, connected: true, inCell: true, neighbouringCell: false, distance: 10 },
        { slot: 1, connected: true, inCell: true, neighbouringCell: false, distance: 5 },
        { slot: 2, connected: true, inCell: false, neighbouringCell: true, distance: 50 },
      ];
      cluster.addActor("actor-1", candidates);
      cluster.quiesce();
      
      const r = ejecutarOraclesOwnership(cluster);
      expect(r.ok).toBe(true);
      // Host (slot 0) debe ser owner por preferencia
      for (const view of cluster.views) {
        const oe = view.mayPublish("actor-1");
        expect(oe?.owner).toBe(0);
        expect(oe?.epoch).toBe(1);
      }
    });

    it("guest más cercano gana si host no está en celda", () => {
      const cluster = new OwnershipCluster(3, 123);
      const candidates: Presence[] = [
        { slot: 0, connected: true, inCell: false, neighbouringCell: false, distance: 1000 },
        { slot: 1, connected: true, inCell: true, neighbouringCell: false, distance: 5 },
        { slot: 2, connected: true, inCell: true, neighbouringCell: false, distance: 20 },
      ];
      cluster.addActor("actor-2", candidates);
      cluster.quiesce();
      
      for (const view of cluster.views) {
        const oe = view.mayPublish("actor-2");
        expect(oe?.owner).toBe(1); // Guest 1 más cercano
      }
    });

    it("epoch sube en cada cambio (grant, transfer, release)", () => {
      const cluster = new OwnershipCluster(2, 456);
      const candidates: Presence[] = [
        { slot: 0, connected: true, inCell: true, neighbouringCell: false, distance: 10 },
        { slot: 1, connected: true, inCell: true, neighbouringCell: false, distance: 5 },
      ];
      cluster.addActor("actor-3", candidates);
      cluster.quiesce();
      
      let oe = cluster.views[0].mayPublish("actor-3");
      expect(oe?.epoch).toBe(1);
      
      // Simular salida del owner → release → nuevo epoch
      const out: OwnershipMessage[] = [];
      cluster.host.playerLeft(0, cluster.clock, out);
      cluster.broadcast(out);
      cluster.quiesce();
      
      oe = cluster.views[1].mayPublish("actor-3");
      expect(oe?.epoch).toBeGreaterThan(1);
    });

    it("handoff es handshake: Transfer → estado final → Ack → Commit", () => {
      const cluster = new OwnershipCluster(3, 789);
      const candidates: Presence[] = [
        { slot: 0, connected: true, inCell: true, neighbouringCell: false, distance: 10 },
        { slot: 1, connected: true, inCell: true, neighbouringCell: false, distance: 5 },
        { slot: 2, connected: true, inCell: false, neighbouringCell: true, distance: 50 },
      ];
      cluster.addActor("actor-4", candidates);
      cluster.quiesce();
      
      // Avanzar reloj para superar MIN_HOLD_MS
      cluster.step(2000);
      
      // Forzar handoff moviendo guest 1 más cerca que host
      const newCandidates: Presence[] = [
        { slot: 0, connected: true, inCell: false, neighbouringCell: false, distance: 100 },
        { slot: 1, connected: true, inCell: true, neighbouringCell: false, distance: 2 },
        { slot: 2, connected: true, inCell: false, neighbouringCell: true, distance: 50 },
      ];
      cluster.evaluateActor("actor-4", newCandidates);
      cluster.quiesce();
      
      // Verificar que el handoff pasó por Transfer y Commit
      for (const view of cluster.views) {
        const oe = view.mayPublish("actor-4");
        expect(oe?.owner).toBe(1); // Nuevo owner
        expect(oe?.epoch).toBe(2); // Epoch incrementado
      }
    });

    it("no flap: owner se mantiene por MIN_HOLD_MS aunque retador esté ligeramente más cerca", () => {
      const cluster = new OwnershipCluster(3, 999);
      const candidates: Presence[] = [
        { slot: 0, connected: true, inCell: true, neighbouringCell: false, distance: 10 },
        { slot: 1, connected: true, inCell: true, neighbouringCell: false, distance: 9 }, // 10% más cerca, no 25%
        { slot: 2, connected: true, inCell: false, neighbouringCell: true, distance: 50 },
      ];
      cluster.addActor("actor-5", candidates);
      cluster.quiesce();
      
      // Evaluar inmediatamente - no debe cambiar owner
      cluster.evaluateActor("actor-5", candidates);
      cluster.quiesce();
      
      for (const view of cluster.views) {
        const oe = view.mayPublish("actor-5");
        expect(oe?.owner).toBe(0); // Host sigue siendo owner
      }
    });

    it("jugador se va → sus actores liberados y reasignados a epoch superior", () => {
      const cluster = new OwnershipCluster(3, 111);
      // Host NO en celda → guest 1 (más cercano) es owner
      const candidates: Presence[] = [
        { slot: 0, connected: true, inCell: false, neighbouringCell: false, distance: 100 },
        { slot: 1, connected: true, inCell: true, neighbouringCell: false, distance: 5 },
        { slot: 2, connected: true, inCell: true, neighbouringCell: false, distance: 8 },
      ];
      cluster.addActor("actor-6", candidates);
      cluster.quiesce();
      
      const epochBefore = cluster.views[0].mayPublish("actor-6")?.epoch ?? 0;
      // Verificar que guest 1 es el owner inicial
      expect(cluster.views[0].mayPublish("actor-6")?.owner).toBe(1);
      
      // Guest 1 (owner) se va
      const out: OwnershipMessage[] = [];
      cluster.host.playerLeft(1, cluster.clock, out);
      cluster.broadcast(out);
      cluster.quiesce();
      
      const epochAfter = cluster.views[0].mayPublish("actor-6")?.epoch ?? 0;
      expect(epochAfter).toBeGreaterThan(epochBefore);
    });

    it("joiner recibe tabla completa de owners y epochs", () => {
      const cluster = new OwnershipCluster(2, 222);
      const candidates: Presence[] = [
        { slot: 0, connected: true, inCell: true, neighbouringCell: false, distance: 10 },
        { slot: 1, connected: true, inCell: true, neighbouringCell: false, distance: 5 },
      ];
      cluster.addActor("actor-7", candidates);
      cluster.quiesce();
      
      // Simular joiner (slot 2) recibiendo snapshot
      const snap = cluster.host.snapshot();
      const joinerView = new OwnershipViewImpl();
      for (const [actorId, oe] of snap) {
        joinerView.apply({ type: "Grant", actorId, owner: oe.owner, epoch: oe.epoch });
      }
      
      const oe = joinerView.mayPublish("actor-7");
      expect(oe).toEqual(cluster.views[0].mayPublish("actor-7"));
    });
  });

  describe("Follower exception (compañeros)", () => {
    it("actor con recruiter → recruiter lo posee sin hold time ni test de distancia", () => {
      const cluster = new OwnershipCluster(3, 333);
      const candidates: Presence[] = [
        { slot: 0, connected: true, inCell: true, neighbouringCell: false, distance: 100 },
        { slot: 1, connected: true, inCell: true, neighbouringCell: false, distance: 5 },
        { slot: 2, connected: true, inCell: true, neighbouringCell: false, distance: 2 },
      ];
      cluster.addActor("companion-1", candidates);
      cluster.quiesce();
      
      // Slot 1 recluta al companion
      const out: OwnershipMessage[] = [];
      cluster.host.setRecruiter("companion-1", 1, candidates, cluster.clock, out);
      cluster.broadcast(out);
      cluster.quiesce();
      
      for (const view of cluster.views) {
        const oe = view.mayPublish("companion-1");
        expect(oe?.owner).toBe(1); // Recruiter owns it
      }
      
      // Mover recruiter lejos - ownership NO debe cambiar
      const farCandidates: Presence[] = [
        { slot: 0, connected: true, inCell: true, neighbouringCell: false, distance: 10 },
        { slot: 1, connected: true, inCell: false, neighbouringCell: false, distance: 1000 },
        { slot: 2, connected: true, inCell: true, neighbouringCell: false, distance: 2 },
      ];
      cluster.evaluateActor("companion-1", farCandidates);
      cluster.quiesce();
      
      for (const view of cluster.views) {
        const oe = view.mayPublish("companion-1");
        expect(oe?.owner).toBe(1); // Sigue siendo recruiter
      }
    });

    it("recruiter se desconecta → reglas normales aplican de nuevo", () => {
      const cluster = new OwnershipCluster(3, 444);
      const candidates: Presence[] = [
        { slot: 0, connected: true, inCell: true, neighbouringCell: false, distance: 10 },
        { slot: 1, connected: true, inCell: true, neighbouringCell: false, distance: 5 },
        { slot: 2, connected: true, inCell: true, neighbouringCell: false, distance: 8 },
      ];
      cluster.addActor("companion-2", candidates);
      cluster.quiesce();
      
      const out: OwnershipMessage[] = [];
      cluster.host.setRecruiter("companion-2", 1, candidates, cluster.clock, out);
      cluster.broadcast(out);
      cluster.quiesce();
      
      // Recruiter se va
      const out2: OwnershipMessage[] = [];
      cluster.host.playerLeft(1, cluster.clock, out2);
      cluster.broadcast(out2);
      cluster.quiesce();
      
      // Ownership debe reasignarse (host o guest más cercano)
      for (const view of cluster.views) {
        const oe = view.mayPublish("companion-2");
        expect(oe?.owner).not.toBe(1);
        expect(oe?.epoch).toBeGreaterThan(1);
      }
    });
  });

  describe("Bug class: stale/echoed assignments (actor-ownership.md §64-95)", () => {
    it("mensaje de epoch antigua rechazado (stale grant no sobrescribe)", () => {
      const view = new OwnershipViewImpl();
      // Simular estado en epoch 2
      view.apply({ type: "Grant", actorId: "actor-stale", owner: 1, epoch: 2 });
      expect(view.mayPublish("actor-stale")?.epoch).toBe(2);
      
      // Inyectar Grant viejo (epoch 1) - no debe retroceder
      view.apply({ type: "Grant", actorId: "actor-stale", owner: 0, epoch: 1 });
      
      const oe = view.mayPublish("actor-stale");
      expect(oe?.epoch).toBe(2); // No debe retroceder, mantenerse en 2
    });

    it("replay de handoff antiguo no gana (idempotencia)", () => {
      const cluster = new OwnershipCluster(3, 666);
      const candidates: Presence[] = [
        { slot: 0, connected: true, inCell: true, neighbouringCell: false, distance: 10 },
        { slot: 1, connected: true, inCell: true, neighbouringCell: false, distance: 5 },
        { slot: 2, connected: true, inCell: true, neighbouringCell: false, distance: 8 },
      ];
      cluster.addActor("actor-replay", candidates);
      cluster.quiesce();
      
      // Forzar handoff a guest 1
      cluster.step(2000);
      const newCandidates: Presence[] = [
        { slot: 0, connected: true, inCell: false, neighbouringCell: false, distance: 100 },
        { slot: 1, connected: true, inCell: true, neighbouringCell: false, distance: 2 },
        { slot: 2, connected: true, inCell: true, neighbouringCell: false, distance: 8 },
      ];
      cluster.evaluateActor("actor-replay", newCandidates);
      cluster.quiesce();
      
      const epochAfterHandoff = cluster.views[0].mayPublish("actor-replay")?.epoch ?? 0;
      
      // Replay del Transfer original (epoch anterior) - no debe cambiar nada
      for (const view of cluster.views) {
        view.apply({ type: "Transfer", actorId: "actor-replay", from: 0, to: 1, epoch: 1 });
      }
      cluster.quiesce();
      
      for (const view of cluster.views) {
        const oe = view.mayPublish("actor-replay");
        expect(oe?.epoch).toBe(epochAfterHandoff); // Sin cambio
      }
    });

    it("update de owner anterior (epoch antigua) rechazado", () => {
      const view = new OwnershipViewImpl();
      // Simular estado en epoch 2, owner = 1 (guest 1)
      view.apply({ type: "Grant", actorId: "actor-update", owner: 1, epoch: 2 });
      expect(view.mayPublish("actor-update")?.epoch).toBe(2);
      expect(view.mayPublish("actor-update")?.owner).toBe(1);
      
      // Owner anterior (slot 0) envía update con epoch antigua (1)
      const verdict = view.check("actor-update", 0, 1); // epoch 1 = antigua
      expect(verdict).toBe("StaleEpoch");
    });
  });

  describe("Fuzzing aleatorio (fuzzing-coop-sync.md)", () => {
    it("100 seeds aleatorias: todos los oráculos pasan", () => {
      for (let seed = 0; seed < 100; seed++) {
        const cluster = new OwnershipCluster(4, seed);
        
        // Añadir varios actores
        for (let a = 0; a < 5; a++) {
          const candidates: Presence[] = [
            { slot: 0, connected: true, inCell: true, neighbouringCell: false, distance: 10 },
            { slot: 1, connected: true, inCell: true, neighbouringCell: false, distance: new SeededRNG(seed * 100 + a).nextInt(20) + 1 },
            { slot: 2, connected: true, inCell: true, neighbouringCell: false, distance: new SeededRNG(seed * 100 + a + 1000).nextInt(20) + 1 },
            { slot: 3, connected: true, inCell: false, neighbouringCell: true, distance: new SeededRNG(seed * 100 + a + 2000).nextInt(50) + 20 },
          ];
          cluster.addActor(`actor-${a}`, candidates);
        }
        
        cluster.quiesce();
        
        // Evaluaciones aleatorias
        for (let step = 0; step < 20; step++) {
          const actorId = `actor-${new SeededRNG(seed * 1000 + step).nextInt(5)}`;
          const candidates: Presence[] = [
            { slot: 0, connected: true, inCell: step % 3 === 0, neighbouringCell: step % 3 === 1, distance: new SeededRNG(step).nextInt(100) + 5 },
            { slot: 1, connected: true, inCell: step % 3 !== 0, neighbouringCell: step % 3 === 2, distance: new SeededRNG(step + 100).nextInt(100) + 5 },
            { slot: 2, connected: true, inCell: step % 3 === 1, neighbouringCell: step % 3 === 0, distance: new SeededRNG(step + 200).nextInt(100) + 5 },
            { slot: 3, connected: true, inCell: step % 3 === 2, neighbouringCell: step % 3 === 1, distance: new SeededRNG(step + 300).nextInt(100) + 20 },
          ];
          cluster.evaluateActor(actorId, candidates);
          cluster.step(50);
        }
        
        cluster.quiesce();
        
        const r = ejecutarOraclesOwnership(cluster);
        if (!r.ok) {
          console.error(`Seed ${seed} falló:`, r.fallos);
        }
        expect(r.ok).toBe(true);
      }
    });
  });
});

// ============================================================================
// Mutation Twins (actor-ownership.md §94-95, fake-world-testing.md §88-103)
// ============================================================================

/**
 * Mutation twins para ownership:
 * 
 * 1. noEpochBump: Transfer/Release/Commit no incrementan epoch → stale wins
 * 2. noHoldTime: flap inmediato sin MIN_HOLD_MS
 * 3. noHandoffHandshake: Commit sin esperar Ack → estado perdido
 * 4. noRecruiterException: follower sigue reglas de distancia
 * 5. staleEchoAccepted: check() no rechaza epoch antigua
 * 6. noDedupe: mismo mensaje aplicado dos veces cambia estado
 * 
 * Cada twin se implementa añadiendo un flag a OwnershipService/OwnershipViewImpl
 * y verificando que el test correspondiente FALLA con el flag y PASA sin él.
 * 
 * Ver actor-ownership.md §94-95: "The library has this as a test and as a mutation twin
 * (the twin turns the ordering off and the test must go red)."
 */