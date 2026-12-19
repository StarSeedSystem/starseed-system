import { describe, expect, it } from "vitest";
import {
  UMBRAL_VIDEO_BLE_KBPS,
  MTU_VIDEO_BLE_BYTES,
  videoBleDegradado,
  tipoEstadoVozBle,
  videoBlePermitido,
} from "../adaptacion";

describe("adaptacion BLE", () => {
  describe("MTU_VIDEO_BLE_BYTES", () => {
    it("es ≤ 1 KiB para que la voz pueda pasar entre trozos", () => {
      expect(MTU_VIDEO_BLE_BYTES).toBeLessThanOrEqual(1024);
    });

    it("es suficientemente grande para un fragmento razonable", () => {
      expect(MTU_VIDEO_BLE_BYTES).toBeGreaterThan(200);
    });
  });

  describe("UMBRAL_VIDEO_BLE_KBPS", () => {
    it("es un valor bajo para admitir la variabilidad del Bluetooth", () => {
      expect(UMBRAL_VIDEO_BLE_KBPS).toBeGreaterThanOrEqual(10);
      expect(UMBRAL_VIDEO_BLE_KBPS).toBeLessThanOrEqual(80);
    });
  });

  describe("videoBlePermitido", () => {
    it("se niega si la voz ocupa más del 70% del ancho de banda", () => {
      expect(videoBlePermitido(30, 21).permitido).toBe(false);
    });

    it("permite vídeo cuando la voz ocupa menos del 70%", () => {
      const r = videoBlePermitido(30, 10);
      expect(r.permitido).toBe(true);
      expect(r.kbpsPermitido).toBeGreaterThan(0);
    });

    it("devuelve el techo de kbps permitido limitado por el umbral BLE", () => {
      const r = videoBlePermitido(100, 20);
      expect(r.kbpsPermitido).toBeGreaterThan(0);
      expect(r.kbpsPermitido).toBeLessThanOrEqual(UMBRAL_VIDEO_BLE_KBPS);
    });
  });

  describe("estadoVozBle", () => {
    it("detecta voz inventada (silencio prolongado)", () => {
      expect(tipoEstadoVozBle({ vozBytes: 0, ultimaVozEn: 100, ahora: 10000 })).toBe("inventada");
    });

    it("detecta voz estable cuando no hay señal de problemas", () => {
      expect(tipoEstadoVozBle({ vozBytes: 500, ultimaVozEn: 100, ahora: 300 })).toBe("estable");
    });
  });

  describe("videoBleDegradado", () => {
    it("no pausa cuando la voz está estable", () => {
      const estable = videoBleDegradado("estable", 0);
      expect(estable.debePausar).toBe(false);
      expect(estable.umbralAlcanzado).toBe(false);
    });
  });
});