/**
 * SIM1220-D6 · un mensaje que NUNCA cabe en el cubo de aire no puede quedarse en la cabeza de su cola
 * bloqueándola (y a las clases inferiores) para siempre: se descarta con motivo legible y evento, y el resto sigue.
 * `drainOnce` real de sync.ts; solo el reloj y el transporte son de mentira.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { decodeFrame } from "../codec";
import { AIRTIME_BUCKET_CAPACITY_MS, AIRTIME_P0_RESERVE_MS, initialBudget } from "../constants";

const realTick = () => new Promise<void>((r) => setImmediate(r));
/** Bytes pseudoaleatorios deterministas (no comprimen: muchos trozos). */
const ruido = (n: number, semilla: number) => {
  let x = semilla >>> 0;
  return Buffer.from(Array.from({ length: n }, () => ((x = (x * 1664525 + 1013904223) >>> 0) >>> 24))).toString("base64");
};

async function montar(region: string, preset: string) {
  vi.resetModules();
  vi.useFakeTimers({ toFake: ["setTimeout", "setInterval", "clearTimeout", "clearInterval", "Date"] });
  vi.setSystemTime(new Date("2026-12-20T12:00:00.000Z"));
  const eventos: { type: string; detail: unknown }[] = [];
  vi.stubGlobal("window", { dispatchEvent: (e: { type: string; detail: unknown }) => (eventos.push({ type: e.type, detail: e.detail }), true) });
  const store = await import("../store");
  const sync = await import("../sync");
  store.resetMeshState();
  store.setMeshState({ status: "ready", transport: "serial", region, budget: initialBudget(region) });
  sync.setActiveModemPreset(preset);
  const visto: { cls: string; total: number; msgId: number }[] = [];
  sync.bindSyncTransport(() => ({
    kind: "serial", events: {}, connect: async () => undefined, disconnect: async () => undefined,
    send: async (bytes: Uint8Array) => {
      const d = decodeFrame(bytes)!;
      visto.push({ cls: d.cls, total: d.chunkTotal, msgId: d.msgId });
      return { ok: true };
    },
  }) as never);
  const avanzar = async (ms: number, paso = 1_000) => {
    for (let t = 0; t < ms; t += paso) { await vi.advanceTimersByTimeAsync(Math.min(paso, ms - t)); for (let k = 0; k < 12; k++) await realTick(); }
  };
  return { store, sync, visto, eventos, avanzar };
}

afterEach(async () => {
  try { (await import("../sync")).unbindSyncTransport(); } catch { /* */ }
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("SIM1220-D6 · cubo de aire: lo imposible no bloquea la cola", () => {
  it("aireMaximoAlcanzableMs: P0 el máximo legal (REV1220-8); el resto el cubo menos la reserva; nunca más que el máximo legal de 1 h", async () => {
    const { sync } = await montar("EU_868", "LONG_FAST");
    const b = initialBudget("EU_868");
    expect(sync.aireMaximoAlcanzableMs("P0", b, "EU_868")).toBe(360_000);
    expect(sync.aireMaximoAlcanzableMs("P0", b, "NO_EXISTE")).toBe(AIRTIME_BUCKET_CAPACITY_MS);
    expect(sync.aireMaximoAlcanzableMs("P2", b, "EU_868")).toBe(AIRTIME_BUCKET_CAPACITY_MS - AIRTIME_P0_RESERVE_MS);
    // UA_868: 1 % de 1 h = 36 000 ms, por debajo del cubo de P0
    expect(sync.aireMaximoAlcanzableMs("P0", { ...b, capacityMs: 100_000 }, "UA_868")).toBe(36_000);
  });

  it("un P2 de muchos trozos con LONG_SLOW (más aire del que el cubo dará nunca) se descarta con motivo y evento, y el P2 pequeño de detrás sale", async () => {
    const { sync, store, visto, eventos, avanzar } = await montar("EU_868", "LONG_SLOW");
    sync.enqueueMeshSync({ type: "state-delta", cls: "P2", body: { ns: "x", base: "h", patch: ruido(2100, 12).slice(0, 2800) } });
    sync.enqueueMeshSync({ type: "state-delta", cls: "P2", body: { ns: "y", base: "h", patch: "p" } });
    await avanzar(10 * 60_000);
    expect(visto.some((x) => x.total > 1)).toBe(false); // el imposible no salió (ni un trozo)
    expect(visto.some((x) => x.total === 1)).toBe(true); // el pequeño sí
    expect(sync.peekQueues().P2).toBe(0);
    const ev = eventos.find((e) => e.type === sync.MESH_DESCARTE_EVENT);
    expect(ev).toBeTruthy();
    expect(ev!.detail).toMatchObject({ cls: "P2", type: "state-delta", motivo: "nunca-cabe" });
    expect((ev!.detail as { costeMs: number; maximoMs: number }).costeMs).toBeGreaterThan((ev!.detail as { maximoMs: number }).maximoMs);
    expect(String(store.getMeshState().lastError)).toMatch(/descartado.*nunca cabrá/);
  });

  it("y no bloquea las clases inferiores: un P3 detrás de un P1 imposible también sale", async () => {
    const { sync, visto, avanzar } = await montar("EU_868", "LONG_SLOW");
    sync.enqueueMeshSync({ type: "message", cls: "P1", body: { to: "n2", txt: ruido(900, 5), cv: "c" } });
    sync.enqueueMeshSync({ type: "post", cls: "P3", body: { id: "p1", kind: "n" } });
    await avanzar(15 * 60_000);
    expect(visto.map((x) => x.cls)).toEqual(["P3"]);
  });

  it("lo que solo ESPERA tokens (cabe cuando el cubo se rellene) no se descarta", async () => {
    const { sync, store, visto, avanzar } = await montar("EU_868", "LONG_SLOW");
    store.setMeshState({ budget: { ...initialBudget("EU_868"), availableMs: 0 } });
    sync.enqueueMeshSync({ type: "state-delta", cls: "P2", body: { ns: "y", base: "h", patch: "p" } });
    await avanzar(5_000);
    expect(visto).toHaveLength(0);
    expect(sync.peekQueues().P2).toBe(1); // sigue en cola, esperando
    await avanzar(20 * 60_000);
    expect(visto.map((x) => x.cls)).toEqual(["P2"]);
  });

});

describe("REV1220-8 · P0 mayor que el cubo pero dentro del máximo legal: espera al cubo lleno y sale", () => {
  const alertaGrande = (n: number) => ({ k: "sos", sev: 3, oid: "o1", txt: ruido(n, 31) });

  it("aireMaximoAlcanzableMs de P0 es el máximo legal de la región en 1 h (EU_868: 10 % = 360 s), no el cubo", async () => {
    const { sync } = await montar("EU_868", "LONG_SLOW");
    const b = initialBudget("EU_868");
    expect(sync.aireMaximoAlcanzableMs("P0", b, "EU_868")).toBe(360_000);
    expect(sync.aireMaximoAlcanzableMs("P0", b, "UA_868")).toBe(36_000);
    // P1–P3 siguen sin poder pasar del cubo menos la reserva (su condición de salida no cambia).
    expect(sync.aireMaximoAlcanzableMs("P1", b, "EU_868")).toBe(AIRTIME_BUCKET_CAPACITY_MS - AIRTIME_P0_RESERVE_MS);
  });

  it("una alerta P0 de varios trozos con LONG_SLOW en EU_868 (≈ 1 min de aire > 45 s de cubo) no se descarta: sale entera al llenarse el cubo", async () => {
    const { sync, visto, eventos, avanzar } = await montar("EU_868", "LONG_SLOW");
    sync.enqueueMeshSync({ type: "alert", cls: "P0", body: alertaGrande(700) });
    await avanzar(5_000);
    expect(eventos.find((e) => e.type === sync.MESH_DESCARTE_EVENT)).toBeUndefined();
    expect(sync.peekQueues().P0).toBe(1); // espera (el cubo arranca a un tercio)
    await avanzar(40 * 60_000, 5_000);
    // La compresión corre en hilos REALES: con la máquina cargada (CI) puede acabar después de los 40 min falsos.
    // Se sigue avanzando hasta que la alerta salga entera, con un tope de tiempo real.
    const listo = () => { const v = visto.filter((x) => x.cls === "P0"); return v.length > 0 && v.length === v[0].total; };
    const tope = performance.now() + 20_000;
    while (!listo() && performance.now() < tope) await avanzar(60_000, 5_000);
    const p0 = visto.filter((x) => x.cls === "P0");
    expect(p0.length).toBeGreaterThanOrEqual(5);
    expect(p0.length).toBe(p0[0].total);
    expect(p0[0].total * sync.estimateChunkAirtimeMs()).toBeGreaterThan(AIRTIME_BUCKET_CAPACITY_MS);
    expect(eventos.find((e) => e.type === sync.MESH_DESCARTE_EVENT)).toBeUndefined();
  }, 60_000);

  it("una alerta P0 que pasa del máximo legal (UA_868: 1 % = 36 s) sí se descarta: nunca cabrá", { timeout: 40_000 }, async () => {
    const { sync, visto, eventos, avanzar } = await montar("UA_868", "LONG_SLOW");
    sync.enqueueMeshSync({ type: "alert", cls: "P0", body: alertaGrande(700) });
    // La compresión (CompressionStream) corre en hilos reales: con la máquina cargada (CI) tarda más que unos pocos
    // ticks. Se avanza el reloj falso hasta ver el descarte, con un tope de tiempo REAL para no colgar la prueba.
    const tope = performance.now() + 20_000;
    while (!eventos.some((e) => e.type === sync.MESH_DESCARTE_EVENT) && performance.now() < tope) await avanzar(1_000);
    expect(visto.filter((x) => x.cls === "P0")).toHaveLength(0);
    expect(eventos.find((e) => e.type === sync.MESH_DESCARTE_EVENT)?.detail).toMatchObject({ cls: "P0", motivo: "nunca-cabe" });
  });
});
