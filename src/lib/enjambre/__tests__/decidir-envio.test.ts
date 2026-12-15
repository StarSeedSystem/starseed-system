import { describe, it, expect } from "vitest";
import {
  decidirEnvio, textoCamino, UMBRAL_CLASICO_BYTES,
  type Decision, type EntradaEnvio,
} from "../decidir-envio";
import type { Ambito } from "../semilla";

type EntradaParcial = Partial<Omit<EntradaEnvio, "ambito" | "hayWifi">> & {
  ambito: Ambito;
  hayWifi: boolean;
};

const UMbral = UMBRAL_CLASICO_BYTES;

describe("decidir-envio", () => {
  describe("UMBRAL_CLASICO_BYTES", () => {
    it("es 8 MiB", () => {
      expect(UMBRAL_CLASICO_BYTES).toBe(8 * 1024 * 1024);
    });
  });

  describe("decidirEnvio", () => {
    const base: EntradaParcial = { ambito: "privado", hayWifi: true };

    it("ajustes activos false → clásico", () => {
      const r = decidirEnvio({ ...base, bytes: 1024, destinatarios: 1, ajustes: { activo: false }, hayWifi: true });
      expect(r.camino).toBe("clasico");
      expect(r.motivo).toBe("El enjambre está apagado.");
    });

    it("soloWifi y sin Wi-Fi → clásico", () => {
      const r = decidirEnvio({ ...base, bytes: 1024, destinatarios: 1, ajustes: { soloWifi: true, activo: true }, hayWifi: false });
      expect(r.camino).toBe("clasico");
      expect(r.motivo).toBe("Sin Wi‑Fi: se usa el envío directo.");
    });

    it("ámbito público → enjambre", () => {
      const r = decidirEnvio({ ...base, bytes: 1024, destinatarios: 1, ambito: "publico" });
      expect(r.camino).toBe("enjambre");
      expect(r.motivo).toBe("Ámbito público: siempre enjambre.");
    });

    it("esActualizacion → enjambre", () => {
      const r = decidirEnvio({ ...base, bytes: 1024, destinatarios: 1, ambito: "privado", esActualizacion: true });
      expect(r.camino).toBe("enjambre");
      expect(r.motivo).toBe("Es actualización: se usa el enjambre.");
    });

    it("destinatarios >= 2 → enjambre", () => {
      const r = decidirEnvio({ ...base, bytes: 1024, destinatarios: 2, ambito: "privado" });
      expect(r.camino).toBe("enjambre");
      expect(r.motivo).toBe("Múltiples destinatarios: se usa el enjambre.");
    });

    it("bytes > umbral → enjambre", () => {
      const r = decidirEnvio({ ...base, bytes: UMbral + 1, destinatarios: 1 });
      expect(r.camino).toBe("enjambre");
      expect(r.motivo).toContain("Supera umbral");
    });

    it("bytes exactos 8 MiB → clásico", () => {
      const r = decidirEnvio({ ...base, bytes: UMbral, destinatarios: 1 });
      expect(r.camino).toBe("clasico");
      expect(r.motivo).toBe("Envío directo (clásico).");
    });

    it("1 KiB a 3 destinatarios → enjambre", () => {
      const r = decidirEnvio({ ...base, bytes: 1024, destinatarios: 3 });
      expect(r.camino).toBe("enjambre");
    });

    it("entrada inválida (bytes negativo) → clásico", () => {
      const r = decidirEnvio({ ...base, bytes: -1, destinatarios: 1 });
      expect(r.camino).toBe("clasico");
      expect(r.motivo).toBe("Datos de envío no válidos.");
    });

    it("entrada inválida (bytes NaN) → clásico", () => {
      const r = decidirEnvio({ ...base, bytes: NaN, destinatarios: 1 });
      expect(r.camino).toBe("clasico");
      expect(r.motivo).toBe("Datos de envío no válidos.");
    });

    it("entrada inválida (bytes null) → clásico", () => {
      const r = decidirEnvio({ ...base, bytes: null as any, destinatarios: 1 });
      expect(r.camino).toBe("clasico");
      expect(r.motivo).toBe("Datos de envío no válidos.");
    });

    it("entrada inválida (destinataros < 1) → clásico", () => {
      const r = decidirEnvio({ ...base, bytes: 1024, destinatarios: 0 });
      expect(r.camino).toBe("clasico");
      expect(r.motivo).toBe("Datos de envío no válidos.");
    });

    it("órden de prioridad: ajustes ganan a todo", () => {
      // Even with publico and > umbral, activo:false wins
      const r = decidirEnvio({
        bytes: UMbral + 1,
        destinatarios: 5,
        ambito: "publico",
        ajustes: { activo: false },
        hayWifi: true,
      });
      expect(r.camino).toBe("clasico");
      expect(r.motivo).toBe("El enjambre está apagado.");
    });
  });

  describe("textoCamino", () => {
    it("formatea decisión de enjambre", () => {
      const d: Decision = { camino: "enjambre", motivo: "Supera umbral clásico (≥ 8 MiB): se usa el enjambre." };
      expect(textoCamino(d)).toBe("Se enviará por el enjambre: Supera umbral clásico (≥ 8 MiB): se usa el enjambre.");
    });

    it("formatea decisión clásica", () => {
      const d: Decision = { camino: "clasico", motivo: "Envío directo (clásico)." };
      expect(textoCamino(d)).toBe("Se enviará por el enjambre: Envío directo (clásico).");
    });
  });
});