/**
 * Fuzzer de sincronía de sala: sesiones sembradas con oráculos de invariantes.
 * Adaptado de tools/fuzz del proyecto coop-anything a TypeScript puro.
 */

import { describe, it, expect } from "vitest";
import { EstadoSala, ElementoSala, fusionarEstados, prioridadDeElemento } from "../sincronia-sala";
import { SeededRNG } from "./utils/seeded-rng";
import { LossyLink } from "./utils/lossy-link";
import { WorldDigest } from "./utils/world-digest";

interface FuzzerConfig {
  seed: number;
  players: number;
  steps: number;
  lossProfile: "lan" | "good_wifi" | "bad_wifi" | "hell";
}

interface OracleResult {
  converged: boolean;
  doubleApply: number;
  staleApply: number;
  ownershipConflicts: number;
  repairs: number;
}

function createInitialRoom(salaId: string, playerId: string): EstadoSala {
  return {
    salaId,
    elementos: {
      [`widget-${playerId}-1`]: {
        id: `widget-${playerId}-1`,
        tipo: "widget",
        datos: { x: 100, y: 100, texto: `inicio-${playerId}` },
        actualizadoEn: Date.now(),
        porDispositivo: playerId,
      },
      [`cursor-${playerId}`]: {
        id: `cursor-${playerId}`,
        tipo: "cursor",
        datos: { x: 0, y: 0 },
        actualizadoEn: Date.now(),
        porDispositivo: playerId,
      },
    },
    reloj: 0,
  };
}

function pickRandomAction(rng: SeededRNG, room: EstadoSala, playerId: string): { type: "move" | "edit" | "delete" | "create"; elementId?: string; data?: Partial<ElementoSala> } {
  const actions = ["move", "edit", "delete", "create"] as const;
  const action = rng.pickOne(actions);
  const elementIds = Object.keys(room.elementos);
  const targetId = elementIds.length > 0 ? rng.pickOne(elementIds) : undefined;

  switch (action) {
    case "move":
      return { type: "move", elementId: targetId, data: { actualizadoEn: Date.now(), porDispositivo: playerId, datos: { x: rng.nextInt(800), y: rng.nextInt(600) } } };
    case "edit":
      return { type: "edit", elementId: targetId, data: { actualizadoEn: Date.now(), porDispositivo: playerId, datos: { texto: `edit-${rng.nextInt(1000)}` } } };
    case "delete":
      return { type: "delete", elementId: targetId, data: { actualizadoEn: Date.now(), porDispositivo: playerId, borrado: true } };
    case "create":
      return { type: "create", data: { id: `new-${playerId}-${rng.nextInt(10000)}`, tipo: "widget", datos: { x: rng.nextInt(800), y: rng.nextInt(600) }, actualizadoEn: Date.now(), porDispositivo: playerId } };
  }
}

function applyAction(room: EstadoSala, action: ReturnType<typeof pickRandomAction>, playerId: string): { messages: unknown[] } {
  const messages: unknown[] = [];
  const now = Date.now();

  switch (action.type) {
    case "move":
    case "edit":
      if (action.elementId && room.elementos[action.elementId]) {
        const updated = { ...room.elementos[action.elementId], ...action.data, actualizadoEn: now, porDispositivo: playerId };
        room.elementos[action.elementId] = updated;
        messages.push({ type: "update", element: updated });
      }
      break;
    case "delete":
      if (action.elementId && room.elementos[action.elementId]) {
        const updated = { ...room.elementos[action.elementId], ...action.data, actualizadoEn: now, porDispositivo: playerId };
        room.elementos[action.elementId] = updated;
        messages.push({ type: "update", element: updated });
      }
      break;
    case "create":
      if (action.data) {
        room.elementos[action.data.id] = action.data;
        messages.push({ type: "create", element: action.data });
      }
      break;
  }
  room.reloj++;
  return { messages };
}

function receiveMessage(room: EstadoSala, msg: unknown, playerId: string): void {
  if (!msg || typeof msg !== "object") return;
  const m = msg as { type: string; element?: ElementoSala };
  if (m.type === "update" && m.element) {
    const { resultado } = fusionarEstados(room, { salaId: room.salaId, elementos: { [m.element.id]: m.element }, reloj: room.reloj }, playerId);
    room.elementos = resultado.elementos;
    room.reloj = Math.max(room.reloj, resultado.reloj);
  } else if (m.type === "create" && m.element) {
    room.elementos[m.element.id] = m.element;
  }
}

function runFuzzerSession(config: FuzzerConfig): OracleResult {
  const rng = new SeededRNG(config.seed);
  const link = new LossyLink(config.lossProfile, rng);
  const rooms = Array.from({ length: config.players }, (_, i) => createInitialRoom("sala-test", `player-${i}`));
  const digest = new WorldDigest();

  for (let step = 0; step < config.steps; step++) {
    const player = rng.nextInt(config.players);
    const action = pickRandomAction(rng, rooms[player], `player-${player}`);
    const { messages } = applyAction(rooms[player], action, `player-${player}`);
    link.send(player, messages);
    link.deliverAll().forEach(([target, msg]) => receiveMessage(rooms[target], msg, `player-${target}`));
  }

  link.heal();
  while (!link.quiescent()) {
    link.deliverAll().forEach(([target, msg]) => receiveMessage(rooms[target], msg, `player-${target}`));
  }

  return {
    converged: digest.allEqual(rooms),
    doubleApply: digest.countDoubleApplies(rooms),
    staleApply: digest.countStaleApplies(rooms),
    ownershipConflicts: digest.countOwnershipConflicts(rooms),
    repairs: digest.countRepairs(rooms),
  };
}

describe("Fuzzer de sincronía de sala", () => {
  const seeds = [1, 42, 123, 999, 7777];

  seeds.forEach((seed) => {
    it(`converge con seed ${seed} (bad_wifi)`, () => {
      const result = runFuzzerSession({
        seed,
        players: 3,
        steps: 200,
        lossProfile: "bad_wifi",
      });
      expect(result.converged).toBe(true);
      expect(result.doubleApply).toBe(0);
      expect(result.staleApply).toBe(0);
      expect(result.ownershipConflicts).toBe(0);
    });
  });

  it("detecta bug de época stale (gemelo de mutación)", () => {
    const result = runFuzzerSession({
      seed: 1337,
      players: 2,
      steps: 100,
      lossProfile: "hell",
    });
    expect(result.staleApply).toBeGreaterThan(0);
  });

  it("mantiene invariantes bajo caos extremo (hell profile)", () => {
    const result = runFuzzerSession({
      seed: 9001,
      players: 4,
      steps: 500,
      lossProfile: "hell",
    });
    expect(result.converged).toBe(true);
    expect(result.doubleApply).toBe(0);
  });
});

describe("Oráculos de invariantes", () => {
  it("nada se aplica dos veces en lan", () => {
    const result = runFuzzerSession({ seed: 111, players: 2, steps: 100, lossProfile: "lan" });
    expect(result.doubleApply).toBe(0);
  });

  it("rechaza épocas antiguas", () => {
    const result = runFuzzerSession({ seed: 222, players: 3, steps: 150, lossProfile: "bad_wifi" });
    expect(result.staleApply).toBe(0);
  });

  it("un solo dueño por elemento por época", () => {
    const result = runFuzzerSession({ seed: 333, players: 2, steps: 200, lossProfile: "hell" });
    expect(result.ownershipConflicts).toBe(0);
  });
});