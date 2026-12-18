/**
 * SIM1217C · banco de simulación — privacidad por capa del planificador de vías.
 * Comprueba que la capa privada solo use vías con cifrado E2E y la pública acepte vías firmadas.
 * Función pura: no hay cable, no hay red.
 */
import { describe, expect, it } from "vitest";
import type { EnlaceDisponible } from "@/lib/malla/eleccion-enlace";
import { fichaDeTipo } from "@/lib/malla/conectores/fichas";
import { planificarVias, type ContextoVias, type DatoVia } from "@/lib/malla/conectores/planificador-vias";
import type { PrivacidadDato, TipoDato, ViaViva } from "@/lib/malla/conectores/tipos";

function via(p: Partial<EnlaceDisponible> & Pick<EnlaceDisponible, "id" | "tipo">): ViaViva {
  const e: EnlaceDisponible = {
    etiqueta: p.id,
    alcanza: { syncDeviceId: "B" },
    abierto: true,
    sinInternet: true,
    admite: { mensaje: true, archivo: true, flujo: false },
    ...p,
  };
  return { conectorId: e.tipo, enlace: e, ficha: fichaDeTipo(e.tipo, e) };
}

const ctx: ContextoVias = { bateria: null, coste: "libre" };
const ctxCifrado: ContextoVias = { bateria: null, coste: "libre", ajustes: { exigirCifrado: true } };

const dato = (tipo: TipoDato, bytes: number, privacidad: PrivacidadDato = "publico"): DatoVia => ({
  tipo,
  bytes,
  urgencia: "normal",
  privacidad,
  destino: { syncDeviceId: "B", identidadRele: "fp", nodoLora: 1 },
});

describe("SIM1217C · planificador: privacidad por capa (pública vs privada)", () => {
  // Enlaces de prueba con diferentes estados de cifrado
  const enlaceCifrado = via({ id: "local:cifrado", tipo: "local", cifrado: "cifrado", capacidadKbps: 20_000, admite: { mensaje: true, archivo: true, flujo: true } });
  const enlaceSinCifrar = via({ id: "local:sin-cifrar", tipo: "local", cifrado: "sin-cifrar", capacidadKbps: 20_000, admite: { mensaje: true, archivo: true, flujo: true } });
  const enlacePendiente = via({ id: "local:pendiente", tipo: "local", cifrado: "pendiente", capacidadKbps: 20_000, admite: { mensaje: true, archivo: true, flujo: true } });
  const enlaceWebRTC = via({ id: "local:webrtc", tipo: "local", cifrado: undefined, capacidadKbps: 20_000, admite: { mensaje: true, archivo: true, flujo: true } });
  const enlaceNativoCifrado = via({ id: "nativo:cifrado", tipo: "nativo", cifrado: "cifrado", capacidadKbps: 20_000, ruta: "misma-red-local", admite: { mensaje: true, archivo: true, flujo: false } });
  const enlaceNativoSinCifrar = via({ id: "nativo:sin-cifrar", tipo: "nativo", cifrado: "sin-cifrar", capacidadKbps: 20_000, ruta: "misma-red-local", admite: { mensaje: true, archivo: true, flujo: false } });
  const enlaceCuenta = via({ id: "cuenta:B", tipo: "cuenta", cifrado: "cifrado", capacidadKbps: 5000, ruta: "internet-directo", admite: { mensaje: true, archivo: true, flujo: true } });
  const enlaceRele = via({ id: "rele", tipo: "rele", cifrado: "cifrado", alcanza: { difusion: true }, sinInternet: false, admite: { mensaje: true, archivo: false, flujo: false } });

  describe("capa PRIVADA / INTERNA: solo vías con cifrado E2E", () => {
    it("mensaje privado: usa enlace cifrado y rechaza sin-cifrar", () => {
      const p = planificarVias(dato("mensaje", 100, "privado"), [enlaceCifrado, enlaceSinCifrar], ctx);
      expect(p.pasos.map((x) => x.enlaceId)).toEqual(["local:cifrado"]);
      expect(p.rechazadas.some((r) => r.enlaceId === "local:sin-cifrar" && /cifr/i.test(r.motivo))).toBe(true);
    });

    it("mensaje interno: usa enlace cifrado y rechaza sin-cifrar", () => {
      const p = planificarVias(dato("mensaje", 100, "interno"), [enlaceCifrado, enlaceSinCifrar], ctx);
      expect(p.pasos.map((x) => x.enlaceId)).toEqual(["local:cifrado"]);
      expect(p.rechazadas.some((r) => r.enlaceId === "local:sin-cifrar" && /cifr/i.test(r.motivo))).toBe(true);
    });

    it("mensaje privado: usa WebRTC (cifrado propio) y rechaza sin-cifrar", () => {
      const p = planificarVias(dato("mensaje", 100, "privado"), [enlaceWebRTC, enlaceSinCifrar], ctx);
      expect(p.pasos.map((x) => x.enlaceId)).toEqual(["local:webrtc"]);
      expect(p.rechazadas.some((r) => r.enlaceId === "local:sin-cifrar" && /cifr/i.test(r.motivo))).toBe(true);
    });

    it("mensaje privado: rechaza pendiente (no está listo)", () => {
      const p = planificarVias(dato("mensaje", 100, "privado"), [enlacePendiente, enlaceSinCifrar], ctx);
      expect(p.pasos).toEqual([]);
      expect(p.escalon).toBe("ninguno");
      expect(p.rechazadas.some((r) => r.enlaceId === "local:pendiente" && /cifr/i.test(r.motivo))).toBe(true);
    });

    it("mensaje privado: sin enlaces cifrados → espera (ninguno) con propuesta", () => {
      const p = planificarVias(dato("mensaje", 100, "privado"), [enlaceSinCifrar], ctx);
      expect(p.pasos).toEqual([]);
      expect(p.escalon).toBe("ninguno");
      expect(p.proponer).toBe(true);
    });

    it("archivo privado: solo por enlaces cifrados (no por relé sin archivos)", () => {
      const p = planificarVias(dato("archivo", 1024 * 1024, "privado"), [enlaceCifrado, enlaceRele], ctx);
      expect(p.pasos.map((x) => x.enlaceId)).toEqual(["local:cifrado"]);
      expect(p.rechazadas.some((r) => r.enlaceId === "rele")).toBe(true);
    });
  });

  describe("capa PÚBLICA: acepta vías firmadas (con o sin cifrado E2E)", () => {
    it("mensaje público: acepta enlace sin-cifrar (firmado) y no lo rechaza", () => {
      const p = planificarVias(dato("mensaje", 100, "publico"), [enlaceSinCifrar, enlaceCifrado], ctx);
      expect(p.pasos.map((x) => x.enlaceId)).toContain("local:sin-cifrar");
      expect(p.rechazadas.length).toBe(0);
    });

    it("mensaje público: prefiere enlace cifrado si está disponible (mejor capacidad)", () => {
      const p = planificarVias(dato("mensaje", 100, "publico"), [enlaceCifrado, enlaceSinCifrar], ctx);
      expect(p.pasos[0].enlaceId).toBe("local:cifrado");
    });

    it("mensaje público: usa pendiente (se está cifrando)", () => {
      const p = planificarVias(dato("mensaje", 100, "publico"), [enlacePendiente], ctx);
      expect(p.pasos.map((x) => x.enlaceId)).toEqual(["local:pendiente"]);
    });

    it("mensaje público: usa WebRTC", () => {
      const p = planificarVias(dato("mensaje", 100, "publico"), [enlaceWebRTC], ctx);
      expect(p.pasos.map((x) => x.enlaceId)).toEqual(["local:webrtc"]);
    });

    it("archivo público: puede ir por cuenta (internet) cifrada", () => {
      const p = planificarVias(dato("archivo", 1024 * 1024, "publico"), [enlaceCuenta], ctx);
      expect(p.pasos.map((x) => x.enlaceId)).toEqual(["cuenta:B"]);
    });
  });

  describe("interacción con ajustes.exigirCifrado", () => {
    it("exigirCifrado=true: capa pública también rechaza sin-cifrar", () => {
      const p = planificarVias(dato("mensaje", 100, "publico"), [enlaceSinCifrar, enlaceCifrado], ctxCifrado);
      expect(p.pasos.map((x) => x.enlaceId)).toEqual(["local:cifrado"]);
      expect(p.rechazadas.some((r) => r.enlaceId === "local:sin-cifrar" && /cifr/i.test(r.motivo))).toBe(true);
    });

    it("exigirCifrado=true: capa privada sigue rechazando sin-cifrar", () => {
      const p = planificarVias(dato("mensaje", 100, "privado"), [enlaceSinCifrar, enlaceCifrado], ctxCifrado);
      expect(p.pasos.map((x) => x.enlaceId)).toEqual(["local:cifrado"]);
    });
  });

  describe("combinación de medios: BLE, cuenta, relé", () => {
    const bleCifrado = via({ id: "ble:cifrado", tipo: "ble", cifrado: "cifrado", capacidadKbps: 800, maxBytes: 20 * 1024 * 1024, admite: { mensaje: true, archivo: true, flujo: false } });
    const bleSinCifrar = via({ id: "ble:sin-cifrar", tipo: "ble", cifrado: "sin-cifrar", capacidadKbps: 800, maxBytes: 20 * 1024 * 1024, admite: { mensaje: true, archivo: true, flujo: false } });
    const cuentaCifrada = via({ id: "cuenta:cifrada", tipo: "cuenta", cifrado: "cifrado", capacidadKbps: 5000, ruta: "internet-directo", admite: { mensaje: true, archivo: true, flujo: true } });

    it("privado: usa BLE cifrado y cuenta cifrada, rechaza BLE sin-cifrar", () => {
      const p = planificarVias(dato("mensaje", 100, "privado"), [bleCifrado, bleSinCifrar, cuentaCifrada], ctx);
      const ids = p.pasos.map((x) => x.enlaceId);
      expect(ids).toContain("ble:cifrado");
      expect(ids).toContain("cuenta:cifrada");
      expect(ids).not.toContain("ble:sin-cifrar");
    });

    it("público: usa BLE sin-cifrar, BLE cifrado y cuenta cifrada", () => {
      const p = planificarVias(dato("mensaje", 100, "publico"), [bleCifrado, bleSinCifrar, cuentaCifrada], ctx);
      const ids = p.pasos.map((x) => x.enlaceId);
      expect(ids).toContain("ble:cifrado");
      expect(ids).toContain("ble:sin-cifrar");
      expect(ids).toContain("cuenta:cifrada");
    });
  });
});