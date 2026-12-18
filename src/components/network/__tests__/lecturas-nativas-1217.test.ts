// @vitest-environment jsdom
/**
 * Lecturas nativas (RAD1217B): convierten las señales reales del aparato (Wi-Fi con canal/frecuencia y RSSI, BLE con RSSI)
 * a lecturas del espectrograma, con su fuente y hora. Sin datos sigue diciendo que no hay lecturas.
 * Pruebas con lecturas inyectadas (sin red, sin dispositivo real).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import type { DetectedSignal } from "@/ai/astraura/mesh/signals";
import {
  lecturasDeSenalesNativasWifi,
  lecturasDeSenalesNativasBle,
  FUENTE_WIFI_NATIVA,
  FUENTE_BLE_NATIVA,
} from "@/lib/network/radios/lecturas-fuentes";

describe("lecturas-fuentes — señales nativas del aparato", () => {
  const ahora = Date.now();

  const crearSenalWifi = (sobres: Partial<DetectedSignal> = {}): DetectedSignal => ({
    id: "wifi-actual",
    antenna: "ip",
    antennaLabel: "Red IP (router / datos)",
    signalType: "Wi-Fi · red actual (antena del sistema)",
    label: "MiRed",
    detail: "La red a la que está conectada esta Mac, leída del sistema.",
    quality: 0.7,
    qualityDetail: "Señal -61 dBm (−110 al límite · −40 pegado).",
    metrics: [
      { label: "Canal", value: "6" },
      { label: "Banda y ancho", value: "2,4 GHz · 20 MHz" },
      { label: "Señal", value: "-61 dBm" },
      { label: "Ruido", value: "-92 dBm" },
    ],
    compatible: true,
    compatDetail: "Es tu red: por ella salen la malla por IP, el relé y la sincronización.",
    starseed: null,
    placement: { angleRad: 0, radiusFrac: 0.5, accuracyFrac: 0.1, mode: "rf", distanceM: 10, accuracyM: 5, detail: "..." },
    lastHeard: ahora,
    actions: [],
    simulated: false,
    color: "#38bdf8",
    ...sobres,
  });

  const crearSenalBle = (sobres: Partial<DetectedSignal> = {}): DetectedSignal => ({
    id: "ble-directo:v12345678",
    antenna: "ble",
    antennaLabel: "Bluetooth LE",
    signalType: "Bluetooth directo · neurona StarSeed (app nativa)",
    label: "iPhone de Alex",
    detail: "La app nativa oye su anuncio Bluetooth: es de tu cuenta (lo comprueba la clave de faro). Habla con ella sin Wi-Fi ni internet.",
    quality: 0.6,
    qualityDetail: "Señal -75 dBm (−110 al límite · −40 pegado).",
    metrics: [
      { label: "Señal", value: "-75 dBm" },
      { label: "Último anuncio", value: "hace 5 s" },
      { label: "Tipo de aparato", value: "mobile" },
    ],
    compatible: true,
    compatDetail: "Bluetooth directo: mensajes y archivos (≤ 20 MB) entre las dos apps nativas, sin router.",
    starseed: { via: "direct-link", sourceId: "ble-directo:v12345678", neuronId: "neurona-1", name: "iPhone de Alex", ownAccount: true, capabilities: ["Bluetooth directo"], lastSeenMs: ahora },
    placement: { angleRad: 0, radiusFrac: 0.5, accuracyFrac: 0.1, mode: "rf", distanceM: 5, accuracyM: 2, detail: "..." },
    lastHeard: ahora,
    actions: [],
    simulated: false,
    color: "#60a5fa",
    ...sobres,
  });

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(ahora);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe("lecturasDeSenalesNativasWifi", () => {
    it("convierte una señal Wi-Fi nativa con canal y RSSI a LecturaEspectro con frecuencia, potencia, fuente y hora", () => {
      const senal = crearSenalWifi();
      const lecturas = lecturasDeSenalesNativasWifi([senal]);

      expect(lecturas).toHaveLength(1);
      const l = lecturas[0];
      expect(l.frecuenciaKhz).toBe(2_437_000); // canal 6 en 2,4 GHz = 2407 + 5*6 = 2437 MHz = 2_437_000 kHz
      expect(l.anchoKhz).toBe(20_000); // 20 MHz = 20_000 kHz
      expect(l.potenciaDbm).toBe(-61);
      expect(l.ruidoDbm).toBe(-92);
      expect(l.fuente).toBe(FUENTE_WIFI_NATIVA);
      expect(l.medidoEn).toBe(ahora);
      expect(l.origen).toBe("medida");
    });

    it("ignora señales sin canal o sin RSSI", () => {
      const sinCanal = crearSenalWifi({ metrics: [{ label: "Banda", value: "2,4 GHz" }, { label: "Señal", value: "-61 dBm" }] });
      const sinRssi = crearSenalWifi({ metrics: [{ label: "Canal", value: "6" }, { label: "Banda", value: "2,4 GHz" }] });

      expect(lecturasDeSenalesNativasWifi([sinCanal])).toHaveLength(0);
      expect(lecturasDeSenalesNativasWifi([sinRssi])).toHaveLength(0);
    });

    it("soporta banda 5 GHz y 6 GHz", () => {
      const senal5g = crearSenalWifi({
        metrics: [
          { label: "Canal", value: "36" },
          { label: "Banda y ancho", value: "5 GHz · 80 MHz" },
          { label: "Señal", value: "-55 dBm" },
          { label: "Ruido", value: "-95 dBm" },
        ],
      });
      const lecturas5g = lecturasDeSenalesNativasWifi([senal5g]);
      expect(lecturas5g).toHaveLength(1);
      expect(lecturas5g[0].frecuenciaKhz).toBe(5_180_000); // canal 36 en 5 GHz = 5000 + 5*36 = 5180 MHz
      expect(lecturas5g[0].anchoKhz).toBe(80_000);

      const senal6g = crearSenalWifi({
        metrics: [
          { label: "Canal", value: "1" },
          { label: "Banda y ancho", value: "6 GHz · 160 MHz" },
          { label: "Señal", value: "-50 dBm" },
          { label: "Ruido", value: "-90 dBm" },
        ],
      });
      const lecturas6g = lecturasDeSenalesNativasWifi([senal6g]);
      expect(lecturas6g).toHaveLength(1);
      expect(lecturas6g[0].frecuenciaKhz).toBe(5_955_000); // canal 1 en 6 GHz = 5950 + 5*1 = 5955 MHz
      expect(lecturas6g[0].anchoKhz).toBe(160_000);
    });

    it("devuelve array vacío si no hay señales", () => {
      expect(lecturasDeSenalesNativasWifi([])).toEqual([]);
    });
  });

  describe("lecturasDeSenalesNativasBle", () => {
    it("convierte una señal BLE nativa con RSSI a LecturaEspectro en 2,4 GHz con potencia, fuente y hora", () => {
      const senal = crearSenalBle();
      const lecturas = lecturasDeSenalesNativasBle([senal]);

      expect(lecturas).toHaveLength(1);
      const l = lecturas[0];
      // BLE opera en 2,4 GHz (canal 37 aprox = 2402 MHz, pero usamos centro de banda 2440 MHz)
      expect(l.frecuenciaKhz).toBe(2_440_000);
      expect(l.anchoKhz).toBe(2_000); // BLE usa 2 MHz de ancho
      expect(l.potenciaDbm).toBe(-75);
      expect(l.ruidoDbm).toBeNull(); // BLE no da ruido
      expect(l.fuente).toBe(FUENTE_BLE_NATIVA);
      expect(l.medidoEn).toBe(ahora);
      expect(l.origen).toBe("medida");
    });

    it("ignora señales sin RSSI", () => {
      const sinRssi = crearSenalBle({ metrics: [{ label: "Tipo de aparato", value: "mobile" }] });
      expect(lecturasDeSenalesNativasBle([sinRssi])).toHaveLength(0);
    });

    it("devuelve array vacío si no hay señales", () => {
      expect(lecturasDeSenalesNativasBle([])).toEqual([]);
    });
  });
});