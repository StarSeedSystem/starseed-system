import { describe, expect, it } from "vitest";
import { calcularResultadoPulso } from "@/lib/malla/voz-pulsada";

describe("voz-pulsada", () => {
  it("graba corta y envía voz con buena calidad y buen enlace", () => {
    const result = calcularResultadoPulso(3000, 10); // 3s, 10 kbps
    expect(result.enviarVoice).toBe(true);
    expect(result.ofrecerTexto).toBe(false);
    expect(result.tiempoEstimado).toBeLessThan(60);
    expect(result.calidad).toBe("alta");
    expect(result.soloLoRa).toBe(false);
  });

  it("ofrece texto si el tiempo estimado pasa de 60s", () => {
    const result = calcularResultadoPulso(20000, 1); // 20s recorded, 1 kbps link
    expect(result.ofrecerTexto).toBe(true);
    expect(result.enviarVoice).toBe(false);
    expect(result.tiempoEstimado).toBeGreaterThanOrEqual(60);
  });

  it("solo texto por LoRa (kbps null)", () => {
    const result = calcularResultadoPulso(15000, null);
    expect(result.soloLoRa).toBe(true);
    expect(result.enviarVoice).toBe(false);
    expect(result.ofrecerTexto).toBe(true);
  });

  it("calidad media con kbps moderados", () => {
    const result = calcularResultadoPulso(10000, 8); // 10s, 8 kbps
    expect(result.calidad).toBe("media");
  });

  it("calidad baja con kbps bajo", () => {
    const result = calcularResultadoPulso(5000, 3); // 5s, 3 kbps
    expect(result.calidad).toBe("baja");
  });

  it("no envía voz si la pulsación es muy corta (< 500 ms)", () => {
    const result = calcularResultadoPulso(200, 10); // 0.2s, too short
    expect(result.enviarVoice).toBe(false);
    expect(result.ofrecerTexto).toBe(false);
  });
});
