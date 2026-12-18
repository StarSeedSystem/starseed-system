/**
 * SIM1217C · banco de simulación — privacidad por capa (pública/privada) con varias vías.
 * Prueba que `planificarVias` respeta la clase de privacidad de cada dato:
 * - Capa privada/interno: SOLO vías con cifrado E2E (cifrado="cifrado" o "propio" WebRTC DTLS).
 * - Capa pública: vías firmadas (cifrado, propio, pendiente, no-dice); solo "sin-cifrar" se rechaza si exigirCifrado.
 */
import { describe, expect, it } from "vitest";
import type { EnlaceDisponible } from "@/lib/malla/eleccion-enlace";
import { fichaDeTipo } from "@/lib/malla/conectores/fichas";
import { planificarVias, type ContextoVias, type DatoVia } from "@/lib/malla/conectores/planificador-vias";
import type { PrivacidadDato, ViaViva } from "@/lib/malla/conectores/tipos";

const MB = 1024 * 1024;
function via(p: Partial<EnlaceDisponible> & Pick<EnlaceDisponible, "id" | "tipo">): ViaViva {
  const e: EnlaceDisponible = { etiqueta: p.id, alcanza: { syncDeviceId: "B" }, abierto: true, sinInternet: true, admite: { mensaje: true, archivo: true, flujo: false }, ...p };
  return { conectorId: e.tipo, enlace: e, ficha: fichaDeTipo(e.tipo, e) };
}
const ctxBase: ContextoVias = { bateria: null, coste: "libre" };
const dato = (tipo: DatoVia["tipo"], bytes: number, privacidad: PrivacidadDato = "publico"): DatoVia => ({ tipo, bytes, urgencia: "normal", privacidad, destino: { syncDeviceId: "B", identidadRele: "fp", nodoLora: 1 } });

const wCif = via({ id: "e2e", tipo: "local", cifrado: "cifrado", capacidadKbps: 20_000, admite: { mensaje: true, archivo: true, flujo: true } });
const wProp = via({ id: "dtls", tipo: "local", cifrado: undefined, capacidadKbps: 20_000, admite: { mensaje: true, archivo: true, flujo: true } });
const wPen = via({ id: "pend", tipo: "local", cifrado: "pendiente", capacidadKbps: 20_000, admite: { mensaje: true, archivo: true, flujo: true } });
const wND = via({ id: "nd", tipo: "local", cifrado: "no-dice", capacidadKbps: 20_000, admite: { mensaje: true, archivo: true, flujo: true } });
const nSC = via({ id: "nSC", tipo: "nativo", cifrado: "sin-cifrar", capacidadKbps: 10_000 });
const nCif = via({ id: "nCif", tipo: "nativo", cifrado: "cifrado", capacidadKbps: 10_000 });
const rele = via({ id: "rele", tipo: "rele", alcanza: { difusion: true }, sinInternet: false, admite: { mensaje: true, archivo: false, flujo: false } });
const lora = via({ id: "lora", tipo: "lora", alcanza: { difusion: true }, maxBytes: 200, admite: { mensaje: true, archivo: false, flujo: false } });
const ids = (p: ReturnType<typeof planificarVias>) => p.pasos.map((x) => x.enlaceId);

describe("SIM1217C · planificador: privacidad por capa", () => {
  describe("Privada/Interno: solo E2E (cifrado/propio)", () => {
    it("mensaje privado acepta E2E y rechaza pend/no-dice/sin-cifrar/rele/lora", () => {
      const p = planificarVias(dato("mensaje", 100, "privado"), [wCif, wProp, wPen, wND, nSC, rele, lora], ctxBase);
      expect(ids(p)).toEqual(expect.arrayContaining(["e2e", "dtls"]));
      expect(ids(p)).not.toEqual(expect.arrayContaining(["pend", "nd", "nSC", "rele", "lora"]));
    });
    it("archivo privado: solo E2E; rele/lora rechazados (no llevan archivos)", () => {
      const p = planificarVias(dato("archivo", 50_000, "privado"), [wCif, wProp, wPen, rele, lora], ctxBase);
      expect(ids(p)).toEqual(expect.arrayContaining(["e2e", "dtls"]));
      expect(p.rechazadas.some(r => r.enlaceId === "rele")).toBe(true);
      expect(p.rechazadas.some(r => r.enlaceId === "lora")).toBe(true);
    });
    it("interno: misma regla que privado", () => {
      const p = planificarVias(dato("mensaje", 100, "interno"), [wCif, wProp, wPen, wND], ctxBase);
      expect(ids(p)).toEqual(expect.arrayContaining(["e2e", "dtls"]));
      expect(ids(p)).not.toEqual(expect.arrayContaining(["pend", "nd"]));
    });
    it("sin E2E: dato espera (ninguno), no sale en claro", () => {
      const p = planificarVias(dato("mensaje", 100, "privado"), [wPen, wND, nSC, rele], ctxBase);
      expect(p.escalon).toBe("ninguno");
      expect(p.pasos).toEqual([]);
      expect(p.proponer).toBe(true);
    });
  });

  describe("Pública: firmadas (cifrado/propio/pend/no-dice); sin-cifrar solo con exigirCifrado", () => {
    it("mensaje público acepta todo menos sin-cifrar (sin exigirCifrado)", () => {
      const p = planificarVias(dato("mensaje", 100, "publico"), [wCif, wProp, wPen, wND, nSC, nCif], ctxBase);
      expect(ids(p)).toEqual(expect.arrayContaining(["e2e", "dtls", "pend", "nd", "nSC", "nCif"]));
    });
    it("con exigirCifrado: sin-cifrar rechazado, resto pasa", () => {
      const p = planificarVias(dato("mensaje", 100, "publico"), [wCif, wProp, wPen, wND, nSC, nCif], { ...ctxBase, ajustes: { exigirCifrado: true } });
      expect(ids(p)).toEqual(expect.arrayContaining(["e2e", "dtls", "pend", "nd", "nCif"]));
      expect(ids(p)).not.toContain("nSC");
    });
    it("archivo público: rele/lora rechazados (no archivos), WebRTC/nativo pasan", () => {
      const p = planificarVias(dato("archivo", 50_000, "publico"), [wCif, wProp, wPen, wND, nSC, nCif, rele, lora], ctxBase);
      expect(ids(p)).toEqual(expect.arrayContaining(["e2e", "dtls", "pend", "nd", "nSC", "nCif"]));
      expect(p.rechazadas.some(r => r.enlaceId === "rele")).toBe(true);
    });
    it("solo sin-cifrar sin exigirCifradro: pasa", () => {
      const p = planificarVias(dato("mensaje", 100, "publico"), [nSC], ctxBase);
      expect(p.escalon).toBe("completo");
      expect(p.pasos[0]?.enlaceId).toBe("nSC");
    });
  });

  describe("Invariantes: misma vía, distinta privacidad", () => {
    it("pendiente: privada ✗, pública ✓", () => {
      expect(planificarVias(dato("mensaje", 100, "privado"), [wPen], ctxBase).pasos).toEqual([]);
      expect(planificarVias(dato("mensaje", 100, "publico"), [wPen], ctxBase).pasos[0]?.enlaceId).toBe("pend");
    });
    it("no-dice: privada ✗, pública ✓", () => {
      expect(planificarVias(dato("mensaje", 100, "privado"), [wND], ctxBase).pasos).toEqual([]);
      expect(planificarVias(dato("mensaje", 100, "publico"), [wND], ctxBase).pasos[0]?.enlaceId).toBe("nd");
    });
    it("rele: privada ✗, pública ✓ (mensajes)", () => {
      expect(planificarVias(dato("mensaje", 100, "privado"), [rele], ctxBase).pasos).toEqual([]);
      expect(planificarVias(dato("mensaje", 100, "publico"), [rele], ctxBase).pasos[0]?.enlaceId).toBe("rele");
    });
    it("lora: privada ✗, pública ✓ (≤200B)", () => {
      expect(planificarVias(dato("mensaje", 100, "privado"), [lora], ctxBase).pasos).toEqual([]);
      expect(planificarVias(dato("mensaje", 100, "publico"), [lora], ctxBase).pasos[0]?.enlaceId).toBe("lora");
    });
  });
});