/**
 * MAL1201A · elector-caminos: pruebas con transportes simulados.
 * ══════════════════════════════════════════════════════════════════════════════════════════════════
 * Puro: sin red, sin DOM, sin `node:*`, sin `vi.mock`. Solo funciones puras exportadas.
 * `{ describe, it, expect }` de vitest (globals: false).
 */

import { describe, it, expect } from "vitest";
import {
  elegirPorFuncion,
  reevaluar,
  carrilesDeDecision,
  type CarrilMedido,
  type DecisionPareja,
  type Lana,
  PERFILES,
  VIDEO_MIN_KBPS,
} from "../elector-caminos";
import { decidirPareja, lanasPlenas, type NeuronaLanas } from "../matriz-enlaces";

const neurona = (id: string, plataforma: NeuronaLanas["plataforma"]): NeuronaLanas => ({ id, plataforma, lanas: lanasPlenas(plataforma) });

/** Crea una DecisionPareja simulada para tests. */
function decisionSimulada(a: string, b: string, lanas: Lana[]): DecisionPareja {
  return {
    a,
    b,
    lanas: lanas.map((l) => ({ lana: l, motivo: "test" })),
    descartadas: [],
    puntoAcceso: false,
    limite: "test",
  };
}

/** Métricas base para tests. */
function metricasBase(overrides: Record<Lana, Partial<CarrilMedido>> = {} as any): Record<Lana, Partial<CarrilMedido>> {
  const base: Record<Lana, Partial<CarrilMedido>> = {
    awdl: { rttMs: 8, throughputKbps: 45_000, lossPct: 0.001, jitterMs: 2, cifrado: "cifrado" },
    "wifi-aware": { rttMs: 12, throughputKbps: 35_000, lossPct: 0.002, jitterMs: 3, cifrado: "cifrado" },
    "wifi-direct": { rttMs: 15, throughputKbps: 28_000, lossPct: 0.002, jitterMs: 4, cifrado: "cifrado" },
    "ble-l2cap": { rttMs: 35, throughputKbps: 120, lossPct: 0.01, jitterMs: 8, cifrado: "cifrado" },
    "ble-gatt": { rttMs: 45, throughputKbps: 80, lossPct: 0.02, jitterMs: 12, cifrado: "cifrado" },
    "lan-tcp": { rttMs: 4, throughputKbps: 20_000, lossPct: 0.0005, jitterMs: 1, cifrado: "cifrado", nota: "vía router" },
  };
  for (const [k, v] of Object.entries(overrides)) {
    base[k as Lana] = { ...base[k as Lana], ...v };
  }
  return base;
}

describe("MAL1201A · elector-caminos", () => {
  describe("carrilesDeDecision", () => {
    it("convierte DecisionPareja + métricas a CarrilMedido[] con directo=true", () => {
      const decision = decisionSimulada("mac-1", "and-1", ["awdl", "wifi-direct", "ble-l2cap", "lan-tcp"]);
      const metricas = metricasBase();
      const carriles = carrilesDeDecision(decision, metricas);
      expect(carriles).toHaveLength(4);
      expect(carriles.every((c) => c.directo === true)).toBe(true);
      expect(carriles.map((c) => c.lana)).toEqual(["awdl", "wifi-direct", "ble-l2cap", "lan-tcp"]);
      expect(carriles[0].rttMs).toBe(8);
      expect(carriles[0].throughputKbps).toBe(45_000);
      expect(carriles[3].nota).toContain("router");
    });
  });

  describe("elegirPorFuncion · perfil equilibrado (control remoto)", () => {
    it("directo más rápido gana: awdl (8 ms, 45 Mbps) vs wifi-direct (15 ms, 28 Mbps) vs router lan-tcp (4 ms, 20 Mbps, no directo)", () => {
      const decision = decisionSimulada("mac-1", "and-1", ["awdl", "wifi-direct", "ble-l2cap", "lan-tcp"]);
      const metricas = metricasBase();
      const r = elegirPorFuncion(decision, metricas, PERFILES.equilibrado, "test-1", { a: "mac-1", b: "and-1" });

      // Vídeo → mayor caudal directo (awdl 45 Mbps)
      const video = r.asignaciones.find((a) => a.funcion === "video")!;
      expect(video.lana).toBe("awdl");
      expect(video.score).toBeGreaterThan(0.8);

      // Entrada → menor latencia directa (awdl 8 ms)
      const entrada = r.asignaciones.find((a) => a.funcion === "entrada")!;
      expect(entrada.lana).toBe("awdl");

      // Órdenes → menor latencia directa (awdl 8 ms)
      const ordenes = r.asignaciones.find((a) => a.funcion === "ordenes")!;
      expect(ordenes.lana).toBe("awdl");

      // Telemetría → lo que quede (ble-gatt o ble-l2cap)
      const telemetria = r.asignaciones.find((a) => a.funcion === "telemetria")!;
      expect(["ble-l2cap", "ble-gatt"]).toContain(telemetria.lana);

      // Log honesto
      expect(r.log.tipo).toBe("autoenrutamiento");
      expect(r.log.carrilesMedidos).toContain("awdl");
      expect(r.log.asignacion.video.lana).toBe("awdl");
    });

    it("router mucho mejor gana y lo dice: directos malos, router excelente", () => {
      const decision = decisionSimulada("mac-1", "win-1", ["ble-l2cap", "ble-gatt", "lan-tcp"]);
      const metricas = metricasBase({
        "ble-l2cap": { rttMs: 35, throughputKbps: 120, lossPct: 0.01 },
        "ble-gatt": { rttMs: 45, throughputKbps: 80, lossPct: 0.02 },
        "lan-tcp": { rttMs: 2, throughputKbps: 50_000, lossPct: 0.0001, nota: "vía router" },
      });
      const r = elegirPorFuncion(decision, metricas, PERFILES.equilibrado, "test-2", { a: "mac-1", b: "win-1" });

      const video = r.asignaciones.find((a) => a.funcion === "video")!;
      // Router gana por caudal masivo pese a no ser directo
      expect(video.lana).toBe("lan-tcp");
      expect(video.motivo).toContain("router");

      const entrada = r.asignaciones.find((a) => a.funcion === "entrada")!;
      expect(entrada.lana).toBe("lan-tcp");
    });
  });

  describe("reevaluar · carril que cae no corta la sesión", () => {
    it("awdl cae → vídeo reaparece por wifi-direct, sesión continúa", () => {
      const decision = decisionSimulada("mac-1", "and-1", ["awdl", "wifi-direct", "ble-l2cap", "lan-tcp"]);
      const metricasInicial = metricasBase();
      const anterior = elegirPorFuncion(decision, metricasInicial, PERFILES.equilibrado, "test-3", { a: "mac-1", b: "and-1" });

      // Simular caída de awdl (rttMs = null, throughputKbps = 0)
      const metricasCaida = metricasBase({ awdl: { rttMs: null, throughputKbps: 0, lossPct: 1 } });
      const { nuevo, cambios } = reevaluar(anterior, metricasCaida, PERFILES.equilibrado);

      const video = nuevo.asignaciones.find((a) => a.funcion === "video")!;
      expect(video.lana).toBe("wifi-direct");
      expect(cambios.some((c) => c.funcion === "video" && c.de === "awdl" && c.a === "wifi-direct")).toBe(true);
      expect(nuevo.log.reevaluaciones.length).toBeGreaterThan(0);
      expect(nuevo.log.reevaluaciones[0].cambio).toContain("video: awdl → wifi-direct");
    });
  });

  describe("fragmentado por dos carriles reensambla bien", () => {
    it("archivo 5 MiB: awdl 30 Mbps + wifi-direct 20 Mbps → reparto ~60/40", () => {
      const decision = decisionSimulada("mac-1", "and-1", ["awdl", "wifi-direct", "ble-l2cap", "lan-tcp"]);
      const metricas = metricasBase({
        awdl: { rttMs: 10, throughputKbps: 30_000 },
        "wifi-direct": { rttMs: 18, throughputKbps: 20_000 },
      });
      // Perfil masivo para archivos
      const r = elegirPorFuncion(decision, metricas, PERFILES.masivo, "test-4", { a: "mac-1", b: "and-1" });

      const archivo = r.asignaciones.find((a) => a.funcion === "archivo")!;
      expect(archivo.reparto).toBeDefined();
      expect(archivo.reparto!.length).toBeGreaterThanOrEqual(2);
      const l1 = archivo.reparto!.find((r) => r.lana === "awdl")!;
      const l2 = archivo.reparto!.find((r) => r.lana === "wifi-direct")!;
      expect(l1.peso).toBeGreaterThan(l2.peso); // awdl más caudal = más peso
      expect(r.multitrayecto).toBe(true);
    });

    it("vídeo fragmentado cuando un carril no basta (caudal < 3000 kbps)", () => {
      const decision = decisionSimulada("mac-1", "lin-1", ["ble-l2cap", "ble-gatt", "lan-tcp"]);
      const metricas = metricasBase({
        "ble-l2cap": { rttMs: 35, throughputKbps: 120 },
        "ble-gatt": { rttMs: 45, throughputKbps: 80 },
        "lan-tcp": { rttMs: 4, throughputKbps: 20_000, nota: "vía router" },
      });
      const r = elegirPorFuncion(decision, metricas, PERFILES.equilibrado, "test-5", { a: "mac-1", b: "lin-1" });

      const video = r.asignaciones.find((a) => a.funcion === "video")!;
      // Debería fragmentar entre ble-l2cap y lan-tcp (router) porque ble-l2cap solo no llega a VIDEO_MIN_KBPS*2
      expect(video.reparto).toBeDefined();
      if (video.reparto) {
        const lanas = video.reparto.map((r) => r.lana);
        expect(lanas).toContain("lan-tcp"); // router participa
      }
    });
  });

  describe("perfiles de conciencia", () => {
    it("perfil voz prioriza audio (latencia) sobre vídeo", () => {
      const decision = decisionSimulada("and-1", "and-2", ["wifi-aware", "wifi-direct", "ble-l2cap", "ble-gatt", "lan-tcp"]);
      const metricas = metricasBase({
        "wifi-aware": { rttMs: 12, throughputKbps: 35_000 },
        "wifi-direct": { rttMs: 15, throughputKbps: 28_000 },
        "ble-l2cap": { rttMs: 35, throughputKbps: 120 },
      });
      const r = elegirPorFuncion(decision, metricas, PERFILES.voz, "test-6", { a: "and-1", b: "and-2" });

      const audio = r.asignaciones.find((a) => a.funcion === "audio")!;
      // Audio debe ir al de menor latencia (wifi-aware 12 ms)
      expect(audio.lana).toBe("wifi-aware");
    });

    it("perfil internet prioriza caudal para vídeo, acepta router si no hay directo bueno", () => {
      const decision = decisionSimulada("mac-1", "win-1", ["ble-l2cap", "ble-gatt", "lan-tcp"]);
      const metricas = metricasBase({
        "ble-l2cap": { rttMs: 35, throughputKbps: 120 },
        "ble-gatt": { rttMs: 45, throughputKbps: 80 },
        "lan-tcp": { rttMs: 4, throughputKbps: 20_000, nota: "vía router" },
      });
      const r = elegirPorFuncion(decision, metricas, PERFILES.internet, "test-7", { a: "mac-1", b: "win-1" });

      const video = r.asignaciones.find((a) => a.funcion === "video")!;
      expect(video.lana).toBe("lan-tcp");
    });
  });

  describe("log honesto: cada sesión deja qué carriles había, cuáles se midieron, por qué ganó cada uno", () => {
    it("registroElector tiene todos los campos requeridos", () => {
      const decision = decisionSimulada("mac-1", "and-1", ["awdl", "wifi-direct", "ble-l2cap", "lan-tcp"]);
      const metricas = metricasBase();
      const r = elegirPorFuncion(decision, metricas, PERFILES.equilibrado, "test-log", { a: "mac-1", b: "and-1" });

      expect(r.log.tipo).toBe("autoenrutamiento");
      expect(r.log.sesionId).toBe("test-log");
      expect(r.log.pareja).toEqual({ a: "mac-1", b: "and-1" });
      expect(r.log.timestamp).toMatch(/^\d{4}-\d{2}-\d{2}T/);
      expect(r.log.carrilesDisponibles).toHaveLength(4);
      expect(r.log.carrilesMedidos).toEqual(["awdl", "wifi-direct", "ble-l2cap", "lan-tcp"]);
      expect(r.log.asignacion.video.lana).toBe("awdl");
      expect(r.log.asignacion.video.motivo).toContain("score");
      expect(r.log.asignacion.entrada.lana).toBe("awdl");
      expect(r.log.repartoMultitrayecto).toBeNull(); // no hay reparto en este caso
      expect(r.log.reevaluaciones).toEqual([]);
    });
  });
});