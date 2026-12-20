import { describe, expect, it } from "vitest";
import type { EnlaceDisponible } from "@/lib/malla/eleccion-enlace";
import { fichaDeTipo } from "@/lib/malla/conectores/fichas";
import { planificarVias, type ContextoVias, type DatoVia } from "@/lib/malla/conectores/planificador-vias";
import type { ViaViva } from "@/lib/malla/conectores/tipos";

const MB = 1024 * 1024;
function via(p: Partial<EnlaceDisponible> & Pick<EnlaceDisponible, "id" | "tipo">): ViaViva {
  const enlace: EnlaceDisponible = {
    etiqueta: p.id, alcanza: { syncDeviceId: "B" }, abierto: true, sinInternet: false,
    admite: { mensaje: true, archivo: true, flujo: false }, ...p,
  };
  return { conectorId: enlace.tipo, enlace, ficha: fichaDeTipo(enlace.tipo, enlace) };
}

const ctx: ContextoVias = { bateria: null, coste: "libre" };

const wifi = via({ id: "local:1", tipo: "local", rttMs: 5, capacidadKbps: 20_000, cifrado: "cifrado" });
const nativo = via({ id: "nativo:1", tipo: "nativo", capacidadKbps: 20_000, ruta: "misma-red-local", cifrado: "cifrado" });
const ble = via({ id: "ble:1", tipo: "ble", capacidadKbps: 800, maxBytes: 20 * MB, cifrado: "cifrado" });
const lora = via({ id: "lora", tipo: "lora", alcanza: { difusion: true }, maxBytes: 200, admite: { mensaje: true, archivo: false, flujo: false } });
const rele = via({ id: "rele", tipo: "rele", alcanza: { difusion: true }, sinInternet: false, admite: { mensaje: true, archivo: false, flujo: false } });
const releFirmado = via({ id: "rele-firmado", tipo: "rele", alcanza: { difusion: true }, sinInternet: false, admite: { mensaje: true, archivo: false, flujo: false }, cifrado: "cifrado" });
const internet = via({ id: "cuenta:B", tipo: "cuenta", capacidadKbps: 10_000, ruta: "internet-directo" });
const internetFirmado = via({ id: "cuenta-firmado", tipo: "cuenta", capacidadKbps: 10_000, ruta: "internet-directo", cifrado: "cifrado" });
const sinCifrar = via({ id: "nativo:claro", tipo: "nativo", capacidadKbps: 10_000, cifrado: "sin-cifrar" });

function dato(o: Partial<DatoVia> = {}): DatoVia {
  return { tipo: "mensaje", bytes: 100, urgencia: "normal", privacidad: "publico", destino: { syncDeviceId: "B", identidadRele: "fp" }, ...o };
}

const ctxPrivado: ContextoVias = { bateria: null, coste: "libre", ajustes: { exigirCifrado: true } };

describe("SIM1217C · planificarVias: separación de capas privada vs pública", () => {
  describe("Capa PRIVADA (exigirCifrado: true)", () => {
    it("rechaza vías sin cifrar de extremo a extremo: vía nativa sin cifrar es rechazada", () => {
      const p = planificarVias(dato({ privacidad: "privado", bytes: 100 }), [sinCifrar, wifi], ctxPrivado);
      expect(p.pasos.map((x) => x.enlaceId)).toEqual(["local:1"]);
      expect(p.rechazadas.some((r) => r.enlaceId === "nativo:claro")).toBe(true);
      expect(p.rechazadas.find((r) => r.enlaceId === "nativo:claro")?.motivo).toMatch(/cifr/i);
    });

    it("permite vías cifradas: el canal local cifrado se usa sin problema", () => {
      const p = planificarVias(dato({ privacidad: "privado", bytes: 100 }), [wifi], ctxPrivado);
      expect(p.pasos.map((x) => x.enlaceId)).toEqual(["local:1"]);
      expect(p.escalon).toBe("completo");
    });

    it("internet sin cifrar NO se usa para datos privados, incluso con buena capacidad", () => {
      const p = planificarVias(dato({ privacidad: "privado", bytes: 100 }), [sinCifrar, wifi], ctxPrivado);
      expect(p.pasos.map((x) => x.enlaceId)).toEqual(["local:1"]);
      expect(p.rechazadas.some((r) => r.enlaceId === "nativo:claro" && /cifr/i.test(r.motivo))).toBe(true);
    });

    it("si no hay vías cifradas que sirvan, el dato NO se envía", () => {
      const p = planificarVias(dato({ privacidad: "privado", bytes: 100 }), [sinCifrar], ctxPrivado);
      expect(p.pasos).toEqual([]);
      expect(p.escalon).toBe("ninguno");
    });

    it("archivo privado: solo vías cifradas, sin relé ni LoRa (no llevan archivos)", () => {
      const p = planificarVias(dato({ tipo: "archivo", bytes: 1 * MB, privacidad: "privado" }), [wifi, sinCifrar, rele, releFirmado, ble], ctxPrivado);
      expect(p.pasos.map((x) => x.enlaceId)).toEqual(["local:1", "ble:1"]);
      expect(p.rechazadas.map((r) => r.enlaceId)).toContain("rele");
      expect(p.rechazadas.some((r) => r.enlaceId === "nativo:claro" && /cifr/i.test(r.motivo))).toBe(true);
    });
  });

  describe("Capa PÚBLICA (exigirCifrado: false o sin exigir)", () => {
    it("permite vías sin cifrar para datos públicos: el canal claro se usa sin problema", () => {
      const p = planificarVias(dato({ privacidad: "publico", bytes: 100 }), [sinCifrar, wifi], ctx);
      expect(p.pasos.map((x) => x.enlaceId)).toEqual(["local:1", "nativo:claro"]);
      expect(p.escalon).toBe("completo");
    });

    it("internet sin cifrar se usa para datos públicos", () => {
      const p = planificarVias(dato({ privacidad: "publico", bytes: 100 }), [internet, wifi], ctx);
      expect(p.pasos.length).toBeGreaterThan(0);
    });

    it("relé se usa para datos públicos (solo mensajes)", () => {
      const p = planificarVias(dato({ privacidad: "publico", bytes: 100 }), [rele, wifi], ctx);
      expect(p.pasos.map((x) => x.enlaceId)).toEqual(["local:1", "rele"]);
    });
  });

  describe("CAPAS CIFRADAS vs SIN CIFRAR", () => {
    it("cuenta sin cifrar NO se usa para datos privados", () => {
      const p = planificarVias(dato({ privacidad: "privado", bytes: 100 }), [sinCifrar], ctxPrivado);
      expect(p.pasos).toEqual([]);
      expect(p.escalon).toBe("ninguno");
    });

    it("cuenta cifrada se usa para datos privados", () => {
      const p = planificarVias(dato({ privacidad: "privado", bytes: 100 }), [internetFirmado, wifi], ctxPrivado);
      expect(p.pasos.find((x) => x.enlaceId === "cuenta-firmado")).toBeDefined();
    });

    it("cuenta sin cifrar se usa para datos públicos", () => {
      const p = planificarVias(dato({ privacidad: "publico", bytes: 100 }), [internet, wifi], ctx);
      expect(p.pasos.find((x) => x.enlaceId === "cuenta:B")).toBeDefined();
    });
  });
});