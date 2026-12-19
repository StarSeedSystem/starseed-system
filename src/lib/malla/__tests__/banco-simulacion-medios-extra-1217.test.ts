/**
 * SIM1217E · banco de simulación — TURN, Wi‑Fi Aware y AWDL por capa (pública/privada), con pérdida, corte a mitad y vuelta.
 * Usa funciones REALES de `src/lib/llamadas/ice` (TURN) y `src/lib/malla/matriz-enlaces` (wifi-aware, AWDL).
 * Cables, pérdidas y desórdenes son de la simulación; ningún número es medida de aparato.
 * Lo no modelado se deja como `it.todo`: no se pinta como probado.
 */
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { obtenerIceServidores, STUN_POR_DEFECTO, AVISO_SIN_TURN, __olvidarIce } from "@/lib/llamadas/ice";
import { decidirPareja, lanasPlenas, type NeuronaLanas } from "@/lib/malla/matriz-enlaces";
import { crearEnlaceSim, llegadasPorCable, type FallosCable, bytesDePrueba } from "./banco-simulacion-arnes";

beforeAll(() => { vi.useRealTimers(); });
const TURN_EJEMPLO = { urls: ["turn:turn.example.org:3478?transport=udp"], username: "u", credential: "c" } as const;
function respuesta(status: number, cuerpo: unknown): Response {
  return { ok: status >= 200 && status < 300, status, json: async () => cuerpo } as unknown as Response;
}
function neurona(p: "android" | "macos" | "windows" | "linux" | "ios", id: string): NeuronaLanas {
  return { id, plataforma: p, lanas: lanasPlenas(p) };
}

/* TURN (ICE) */
describe("SIM1217E · TURN: servidores ICE y cable", () => {
  beforeEach(() => __olvidarIce());

  it("con proveedor REST devuelve TURN + STUN (STUN primero) y fuente 'rest'", async () => {
    const fetchMock = vi.fn(async () => respuesta(200, { iceServers: [TURN_EJEMPLO], fuente: "rest", ttl: 86400 }));
    const r = await obtenerIceServidores({ fetch: fetchMock as unknown as typeof fetch });
    expect(r.turn).toBe(true); expect(r.fuente).toBe("rest");
    const urls = r.iceServers.flatMap((s) => Array.isArray(s.urls) ? s.urls : [s.urls]);
    expect(urls).toContain("turn:turn.example.org:3478?transport=udp"); expect(urls[0]).toBe("stun:stun.l.google.com:19302");
  });

  it("sin proveedor: solo STUN, turn=false, aviso honesto", async () => {
    const fetchMock = vi.fn(async () => respuesta(200, { iceServers: [], fuente: "stun", ttl: 300 }));
    const r = await obtenerIceServidores({ fetch: fetchMock as unknown as typeof fetch });
    expect(r.turn).toBe(false); expect(r.fuente).toBe("stun");
    expect(r.iceServers).toEqual(STUN_POR_DEFECTO);
    expect(AVISO_SIN_TURN).toBe("Sin servidor de retransmisión: en redes muy cerradas puede no conectar.");
  });

  it("capa PÚBLICA+PRIVADA: candidatos con pérdida 20 % y round-trip ordenado", () => {
    const envios = [{ salidaMs: 0, dato: "candidate:1" }, { salidaMs: 10, dato: "candidate:2" }, { salidaMs: 20, dato: "candidate:3" }];
    const llegadas = llegadasPorCable(envios, { perdida: 0.2, latenciaMs: 50, jitterMs: 10 }, 42);
    expect(llegadas.length).toBeGreaterThan(0); expect(llegadas.length).toBeLessThanOrEqual(envios.length);
    const ida = [{ salidaMs: 0, dato: "offer" }, { salidaMs: 50, dato: "candidate-1" }, { salidaMs: 100, dato: "candidate-2" }];
    const vuelta = [{ salidaMs: 200, dato: "answer" }, { salidaMs: 250, dato: "candidate-3" }];
    expect(llegadasPorCable(ida, { latenciaMs: 40, jitterMs: 5 }, 1).map((x) => x.dato)).toEqual(["offer", "candidate-1", "candidate-2"]);
    expect(llegadasPorCable(vuelta, { latenciaMs: 40, jitterMs: 5 }, 1).map((x) => x.dato)).toEqual(["answer", "candidate-3"]);
  });

  it("capa PRIVADA: corte a mitad — la segunda mitad no llega", async () => {
    let n = 0; const cable = crearEnlaceSim({ semilla: 1, ida: { perdida: 0, descartar: () => ++n > 5 } });
    const rec: string[] = []; const limpiar = cable.b.alMensaje((d) => typeof d === "string" && rec.push(d));
    for (let i = 0; i < 10; i++) cable.a.enviar(`cand-${i}`); await new Promise((r) => setTimeout(r, 50)); limpiar();
    expect(rec.length).toBe(5);
  });
});

/* Wi‑Fi Aware (NAN) */
describe("SIM1217E · Wi‑Fi Aware: decisión y cable", () => {
  it("Android↔Android: wifi-aware primero; otros pares no lo tienen", () => {
    expect(decidirPareja(neurona("android", "A"), neurona("android", "B"), { mismaRed: true }).lanas[0].lana).toBe("wifi-aware");
    expect(decidirPareja(neurona("macos", "A"), neurona("android", "B"), { mismaRed: true }).lanas.some((x) => x.lana === "wifi-aware")).toBe(false);
    expect(decidirPareja(neurona("windows", "A"), neurona("linux", "B"), { mismaRed: true }).lanas.some((x) => x.lana === "wifi-direct")).toBe(true);
  });

  it("capa PÚBLICA+PRIVADA: descubrimiento con pérdida 30 %, corte a mitad, round-trip", async () => {
    const trama = { tipo: "aware-descubrimiento", servicio: "starseed", nonce: bytesDePrueba(16, 7) };
    const envios = Array.from({ length: 20 }, (_, i) => ({ salidaMs: i * 50, dato: { ...trama, seq: i } }));
    const llegadas = llegadasPorCable(envios, { perdida: 0.3, latenciaMs: 20, jitterMs: 15 }, 123);
    expect(llegadas.length).toBeGreaterThan(0); expect(llegadas.length).toBeLessThan(20);
    let n = 0; const cable = crearEnlaceSim({ semilla: 2, ida: { perdida: 0, descartar: () => ++n > 4 } });
    const rec: unknown[] = []; const limpiar = cable.b.alMensaje((d) => rec.push(d));
    for (let i = 0; i < 8; i++) cable.a.enviar(JSON.stringify({ t: "archivo.chunk", idx: i, total: 8, datosB64: "YWJjZGVmZ2g=" }));
    await new Promise((r) => setTimeout(r, 50)); limpiar(); expect(rec.length).toBe(4);
    const handshake = [{ salidaMs: 0, dato: "ndp-request" }, { salidaMs: 50, dato: "ndp-response" }, { salidaMs: 100, dato: "data-path-open" }];
    const datos = Array.from({ length: 5 }, (_, i) => ({ salidaMs: 150 + i * 50, dato: `payload-${i}` }));
    expect(llegadasPorCable(handshake, { latenciaMs: 15, jitterMs: 3 }, 5).map((x) => x.dato)).toEqual(["ndp-request", "ndp-response", "data-path-open"]);
    expect(llegadasPorCable(datos, { latenciaMs: 15, jitterMs: 3, perdida: 0.1 }, 5).length).toBeGreaterThanOrEqual(4);
  });
});

/* AWDL (Apple) */
describe("SIM1217E · AWDL: decisión y cable", () => {
  it("Apple↔Apple: AWDL primero; Mac↔Android no lo tiene", () => {
    expect(decidirPareja(neurona("macos", "A"), neurona("macos", "B"), { mismaRed: true }).lanas[0].lana).toBe("awdl");
    expect(decidirPareja(neurona("ios", "A"), neurona("ios", "B"), { mismaRed: true }).lanas[0].lana).toBe("awdl");
    expect(decidirPareja(neurona("macos", "A"), neurona("ios", "B"), { mismaRed: true }).lanas[0].lana).toBe("awdl");
    expect(decidirPareja(neurona("macos", "A"), neurona("android", "B"), { mismaRed: true }).lanas.some((x) => x.lana === "awdl")).toBe(false);
  });

  it("capa PÚBLICA+PRIVADA: Bonjour con pérdida 25 %, corte a mitad, round-trip", async () => {
    const envios = Array.from({ length: 12 }, (_, i) => ({ salidaMs: i * 200, dato: { tipo: "awdl-bonjour", servicio: "_starseed-p2p._tcp", instancia: `neurona-${i}` } }));
    const llegadas = llegadasPorCable(envios, { perdida: 0.25, latenciaMs: 30, jitterMs: 20 }, 99);
    expect(llegadas.length).toBeGreaterThan(0); expect(llegadas.length).toBeLessThan(12);
    let n = 0; const cable = crearEnlaceSim({ semilla: 3, ida: { perdida: 0, descartar: () => ++n === 4 } });
    const rec: string[] = []; const limpiar = cable.b.alMensaje((d) => typeof d === "string" && rec.push(d));
    for (let i = 0; i < 6; i++) cable.a.enviar(`frame-${i}`); await new Promise((r) => setTimeout(r, 50)); limpiar();
    expect(rec).toHaveLength(5); expect(rec).not.toContain("frame-3");
    const handshake = [{ salidaMs: 0, dato: "bonjour-query" }, { salidaMs: 50, dato: "bonjour-reply" }, { salidaMs: 100, dato: "awdl-link-up" }];
    const datos = Array.from({ length: 6 }, (_, i) => ({ salidaMs: 150 + i * 50, dato: `awdl-data-${i}` }));
    expect(llegadasPorCable(handshake, { latenciaMs: 25, jitterMs: 5 }, 7).map((x) => x.dato)).toEqual(["bonjour-query", "bonjour-reply", "awdl-link-up"]);
    expect(llegadasPorCable(datos, { latenciaMs: 25, jitterMs: 5, perdida: 0.1 }, 7).length).toBeGreaterThanOrEqual(4);
  });
});

/* Lo que el código NO modela */
describe("SIM1217E · NO MODELADO", () => {
  it.todo("TURN: latencia real de retransmisión, relay y firewall; aquí solo credenciales y simulación");
  it.todo("Wi‑Fi Aware: descubrimiento NAN real, publicación/suscripción, NDP y clave; la matriz solo decide carril");
  it.todo("AWDL: sincronía social, action frame, election master/slave, encriptación de enlace; la matriz solo decide carril");
  it.todo("Cifrado de capa de enlace propio de Wi‑Fi Aware/AWDL: el código usa el trinquete E2E de la malla cristalina");
});