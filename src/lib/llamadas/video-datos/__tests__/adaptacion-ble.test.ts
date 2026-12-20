import { describe, expect, it } from "vitest";
import {
  UMBRAL_VIDEO_BLE_KBPS,
  MTU_VIDEO_BLE_BYTES,
  UMBRAL_LATENCIA_VOZ_MS,
  UMBRAL_VOZ_HUECO_BYTES,
  UMBRAL_VOZ_TRANSMITIDO_BYTES,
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
      expect(tipoEstadoVozBle({ vozBytes: 0, ultimaVozEn: 100, ahora: 300 })).toBe("estable");
      expect(tipoEstadoVozBle({ vozBytes: UMBRAL_VOZ_TRANSMITIDO_BYTES, ultimaVozEn: 100, ahora: 300 })).toBe("estable");
    });

    // SIM1220-D3: «reciente» comparaba BYTES en cola con un umbral en MILISEGUNDOS (`vozBytes < UMBRAL_LATENCIA_VOZ_MS`):
    // 600 B de voz recién salida (menos de un paquete ADPCM) se tomaban por «estable». El tope es en bytes: el hueco del vídeo.
    it("«reciente»: voz saliendo ahora (más que un resto y por debajo del hueco del vídeo, en BYTES), con la última voz reciente", () => {
      expect(tipoEstadoVozBle({ vozBytes: 600, ultimaVozEn: 100, ahora: 300 })).toBe("reciente");
      expect(tipoEstadoVozBle({ vozBytes: UMBRAL_VOZ_HUECO_BYTES - 1, ultimaVozEn: 100, ahora: 300 })).toBe("reciente");
      expect(tipoEstadoVozBle({ vozBytes: UMBRAL_VOZ_HUECO_BYTES, ultimaVozEn: 100, ahora: 300 })).toBe("estable");
    });
  });

  describe("videoBleDegradado", () => {
    it("no pausa cuando la voz está estable", () => {
      const estable = videoBleDegradado("estable", 0);
      expect(estable.debePausar).toBe(false);
      expect(estable.umbralAlcanzado).toBe(false);
    });

    // SIM1220-D3: la condición era `retrasoMs > UMBRAL_LATENCIA_VOZ_MS + retrasoMs`, que nunca se cumple.
    it("pausa con voz «tardia» en cuanto el retraso pasa del umbral (y no antes)", () => {
      for (const r of [UMBRAL_LATENCIA_VOZ_MS + 1, 640, 2000, 10_000]) {
        expect(videoBleDegradado("tardia", r)).toMatchObject({ debePausar: true, umbralAlcanzado: true, motivo: "voz-tardia" });
      }
      expect(videoBleDegradado("tardia", UMBRAL_LATENCIA_VOZ_MS).debePausar).toBe(false);
      expect(videoBleDegradado("tardia", 100).debePausar).toBe(false);
    });

    it("con voz «inventada» pausa a partir de 4 umbrales de retraso; «reciente» y «estable» nunca pausan", () => {
      expect(videoBleDegradado("inventada", 4 * UMBRAL_LATENCIA_VOZ_MS).debePausar).toBe(false);
      expect(videoBleDegradado("inventada", 4 * UMBRAL_LATENCIA_VOZ_MS + 1)).toMatchObject({ debePausar: true, motivo: "voz-inventada" });
      expect(videoBleDegradado("reciente", 10_000).debePausar).toBe(false);
      expect(videoBleDegradado("estable", 10_000).debePausar).toBe(false);
    });
  });
});