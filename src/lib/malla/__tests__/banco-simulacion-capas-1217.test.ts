/**
 * SIM1217C · banco de simulación — privacidad por capa (pública/privada) con varias vías.
 * Prueba que la capa privada solo use vías cifradas de extremo a extremo y que la pública pueda usar vías firmadas.
 */
import { describe, expect, it } from "vitest";
import type { EnlaceDisponible } from "@/lib/malla/eleccion-enlace";
import { fichaDeTipo } from "@/lib/malla/conectores/fichas";
import { planificarVias, type ContextoVias, type DatoVia } from "@/lib/malla/conectores/planificador-vias";
import type { PrivacidadDato, TipoDato, ViaViva } from "@/lib/malla/conectores/tipos";

const MB = 1024 * 1024;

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

const dato = (tipo: TipoDato, bytes: number, privacidad: PrivacidadDato = "publico"): DatoVia => ({
  tipo,
  bytes,
  urgencia: "normal",
  privacidad,
  destino: { syncDeviceId: "B", identidadRele: "fp", nodoLora: 1 },
});

describe("SIM1217C · planificador: privacidad por capa (pública vs privada)", () => {
  // Vías de prueba con diferentes estados de cifrado
  const sinCifrar = via({ id: "nativo:viejo", tipo: "nativo", cifrado: "sin-cifrar", capacidadKbps: 20_000 });
  const pendiente = via({ id: "nativo:pendiente", tipo: "nativo", cifrado: "pendiente", capacidadKbps: 15_000 });
  const cifrado = via({ id: "nativo:nuevo", tipo: "nativo", cifrado: "cifrado", capacidadKbps: 10_000 });
  const propio = via({ id: "local:webrtc", tipo: "local", cifrado: "propio", capacidadKbps: 50_000, admite: { mensaje: true, archivo: true, flujo: true } });

  describe("Capa PRIVADA (privado/interno): solo vías con cifrado de extremo a extremo", () => {
    it("rechaza 'sin-cifrar' aunque NO esté activado 'exigirCifrado'", () => {
      const p = planificarVias(dato("mensaje", 100, "privado"), [sinCifrar, cifrado], ctx);
      expect(p.pasos.map((x) => x.enlaceId)).toEqual(["nativo:nuevo"]);
      expect(p.rechazadas.some((r) => r.enlaceId === "nativo:viejo" && /cifr/i.test(r.motivo))).toBe(true);
    });

    it("rechaza 'pendiente' (negociación en curso) para datos privados", () => {
      const p = planificarVias(dato("mensaje", 100, "privado"), [pendiente, cifrado], ctx);
      expect(p.pasos.map((x) => x.enlaceId)).toEqual(["nativo:nuevo"]);
      expect(p.rechazadas.some((r) => r.enlaceId === "nativo:pendiente" && /cifr|pendiente/i.test(r.motivo))).toBe(true);
    });

    it("acepta 'cifrado' (E2E) y 'propio' (WebRTC) para datos privados", () => {
      const p = planificarVias(dato("mensaje", 100, "privado"), [cifrado, propio], ctx);
      expect(p.pasos.map((x) => x.enlaceId)).toEqual(["local:webrtc", "nativo:nuevo"]);
    });

    it("con solo 'sin-cifrar' disponible, el dato privado espera (escalón 'ninguno')", () => {
      const p = planificarVias(dato("mensaje", 100, "privado"), [sinCifrar], ctx);
      expect(p.pasos).toEqual([]);
      expect(p.escalon).toBe("ninguno");
      expect(p.rechazadas[0].motivo).toMatch(/cifr/i);
    });

    it("con solo 'pendiente' disponible, el dato privado espera", () => {
      const p = planificarVias(dato("mensaje", 100, "privado"), [pendiente], ctx);
      expect(p.pasos).toEqual([]);
      expect(p.escalon).toBe("ninguno");
      expect(p.rechazadas[0].motivo).toMatch(/cifr|pendiente/i);
    });

    it("lo mismo para 'interno' (más estricto que 'privado')", () => {
      const p = planificarVias(dato("mensaje", 100, "interno"), [sinCifrar, cifrado], ctx);
      expect(p.pasos.map((x) => x.enlaceId)).toEqual(["nativo:nuevo"]);
      expect(p.rechazadas.some((r) => r.enlaceId === "nativo:viejo" && /cifr/i.test(r.motivo))).toBe(true);
    });
  });

  describe("Capa PÚBLICA (publico): acepta vías firmadas y cifradas", () => {
    it("acepta 'sin-cifrar' para datos públicos (compatibilidad con apps antiguas)", () => {
      const p = planificarVias(dato("mensaje", 100, "publico"), [sinCifrar, cifrado], ctx);
      // Sin exigirCifrado, lo público puede usar sin-cifrar (aunque prefiere cifrado por rango)
      expect(p.pasos.map((x) => x.enlaceId)).toContain("nativo:viejo");
    });

    it("acepta 'pendiente' para datos públicos", () => {
      const p = planificarVias(dato("mensaje", 100, "publico"), [pendiente, cifrado], ctx);
      expect(p.pasos.map((x) => x.enlaceId)).toContain("nativo:pendiente");
    });

    it("prefiere 'cifrado' y 'propio' por rango/velocidad, pero no rechaza los demás", () => {
      const p = planificarVias(dato("mensaje", 100, "publico"), [sinCifrar, pendiente, cifrado, propio], ctx);
      // El orden lo decide el rango y la capacidad, pero todos son elegibles
      expect(p.pasos.length).toBe(4);
    });
  });

  describe("Archivos y flujos: misma regla de privacidad por capa", () => {
    it("archivo privado: solo por vías E2E", () => {
      const p = planificarVias(dato("archivo", 50_000, "privado"), [sinCifrar, cifrado, propio], ctx);
      expect(p.pasos.map((x) => x.enlaceId)).toEqual(["local:webrtc", "nativo:nuevo"]);
      expect(p.rechazadas.some((r) => r.enlaceId === "nativo:viejo" && /cifr/i.test(r.motivo))).toBe(true);
    });

    it("archivo público: acepta sin-cifrar y pendiente", () => {
      const p = planificarVias(dato("archivo", 50_000, "publico"), [sinCifrar, pendiente, cifrado], ctx);
      expect(p.pasos.map((x) => x.enlaceId)).toContain("nativo:viejo");
      expect(p.pasos.map((x) => x.enlaceId)).toContain("nativo:pendiente");
    });

    it("voz en vivo privada: solo por vías E2E con ancho suficiente", () => {
      const p = planificarVias(dato("flujo-audio", 0, "privado"), [sinCifrar, cifrado, propio], ctx);
      // Voz necesita 16 kbps; sin-cifrar se rechaza por privacidad
      expect(p.pasos.map((x) => x.enlaceId)).toEqual(["local:webrtc", "nativo:nuevo"]);
    });
  });

  describe("La opción 'exigirCifrado' sigue funcionando como refuerzo adicional", () => {
    const ctxExigir: ContextoVias = { bateria: null, coste: "libre", ajustes: { exigirCifrado: true } };

    it("con exigirCifrado, lo público también rechaza sin-cifrar", () => {
      const p = planificarVias(dato("mensaje", 100, "publico"), [sinCifrar, cifrado], ctxExigir);
      expect(p.pasos.map((x) => x.enlaceId)).toEqual(["nativo:nuevo"]);
      expect(p.rechazadas.some((r) => r.enlaceId === "nativo:viejo" && /cifr/i.test(r.motivo))).toBe(true);
    });

    it("sin exigirCifrado, lo público acepta sin-cifrar; lo privado lo rechaza por su cuenta", () => {
      const pPub = planificarVias(dato("mensaje", 100, "publico"), [sinCifrar, cifrado], ctx);
      const pPriv = planificarVias(dato("mensaje", 100, "privado"), [sinCifrar, cifrado], ctx);
      expect(pPub.pasos.map((x) => x.enlaceId)).toContain("nativo:viejo");
      expect(pPriv.pasos.map((x) => x.enlaceId)).not.toContain("nativo:viejo");
    });
  });
});