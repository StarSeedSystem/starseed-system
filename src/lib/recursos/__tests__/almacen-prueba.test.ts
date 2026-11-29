import { describe, it, expect } from "vitest";
import {
  EstadoMedio,
  PlanPruebaEspacio,
  ResultadoPruebaEspacio,
  OfertaRecortada,
  planPruebaEspacio,
  evaluarPruebaEspacio,
  ofertaTrasMedicion,
} from "../almacen-prueba";

describe("almacen-prueba.ts", () => {
  const planBase: PlanPruebaEspacio = {
    medioId: "medio-1",
    declaradoGb: 100,
    reservaGb: 10,
    cuotaGb: 50,
  };

  describe("planPruebaEspacio", () => {
    it("devuelve plan con valores por defecto correctos", () => {
      const plan = planPruebaEspacio({ medioId: "m1", declaradoGb: 200 });
      expect(plan.medioId).toBe("m1");
      expect(plan.declaradoGb).toBe(200);
      expect(plan.reservaGb).toBe(10);
      expect(plan.cuotaGb).toBe(190); // declaradoGb - reservaGb
    });

    it("usa reserva y cuota personalizadas", () => {
      const plan = planPruebaEspacio({ medioId: "m1", declaradoGb: 200, reservaGb: 20, cuotaGb: 80 });
      expect(plan.reservaGb).toBe(20);
      expect(plan.cuotaGb).toBe(80);
    });

    it("lanza si declaradoGb <= 0", () => {
      expect(() => planPruebaEspacio({ medioId: "m1", declaradoGb: 0 })).toThrow();
      expect(() => planPruebaEspacio({ medioId: "m1", declaradoGb: -1 })).toThrow();
    });

    it("lanza si reservaGb >= declaradoGb", () => {
      expect(() => planPruebaEspacio({ medioId: "m1", declaradoGb: 100, reservaGb: 100 })).toThrow();
      expect(() => planPruebaEspacio({ medioId: "m1", declaradoGb: 100, reservaGb: 150 })).toThrow();
    });

    it("lanza si cuotaGb > declaradoGb - reservaGb", () => {
      expect(() => planPruebaEspacio({ medioId: "m1", declaradoGb: 100, reservaGb: 10, cuotaGb: 95 })).toThrow();
    });
  });

  describe("evaluarPruebaEspacio", () => {
    it("estado 'ausente' -> medidoGb = 0, motivo ausente", () => {
      const resultado = evaluarPruebaEspacio(planBase, "ausente", 0);
      expect(resultado.estado).toBe("ausente");
      expect(resultado.medidoGb).toBe(0);
      expect(resultado.motivo).toContain("ausente");
    });

    it("estado 'otro-disco' -> medidoGb = 0, motivo otro disco", () => {
      const resultado = evaluarPruebaEspacio(planBase, "otro-disco", 0);
      expect(resultado.estado).toBe("otro-disco");
      expect(resultado.medidoGb).toBe(0);
      expect(resultado.motivo).toContain("otro disco");
    });

    it("estado 'sin-imagen' -> medidoGb = 0, motivo sin imagen", () => {
      const resultado = evaluarPruebaEspacio(planBase, "sin-imagen", 0);
      expect(resultado.estado).toBe("sin-imagen");
      expect(resultado.medidoGb).toBe(0);
      expect(resultado.motivo).toContain("imagen");
    });

    it("estado 'listo' con medido >= declarado -> medidoGb = declarado, sin recorte", () => {
      const resultado = evaluarPruebaEspacio(planBase, "listo", 100);
      expect(resultado.estado).toBe("listo");
      expect(resultado.medidoGb).toBe(100);
      expect(resultado.discrepanciaGb).toBe(0);
    });

    it("estado 'listo' con medido < declarado -> detecta discrepancia", () => {
      const resultado = evaluarPruebaEspacio(planBase, "listo", 80);
      expect(resultado.estado).toBe("listo");
      expect(resultado.medidoGb).toBe(80);
      expect(resultado.discrepanciaGb).toBe(20);
    });

    it("estado 'listo' con medido > declarado -> usa declarado como máximo", () => {
      const resultado = evaluarPruebaEspacio(planBase, "listo", 120);
      expect(resultado.medidoGb).toBe(100);
      expect(resultado.discrepanciaGb).toBe(0);
    });
  });

  describe("ofertaTrasMedicion", () => {
    it("estado 'ausente' -> oferta 0 GB sin lanzar", () => {
      const resultado = evaluarPruebaEspacio(planBase, "ausente", 0);
      const oferta = ofertaTrasMedicion(planBase, resultado);
      expect(oferta.ofertaGb).toBe(0);
      expect(oferta.motivo).toContain("ausente");
      expect(oferta.recortada).toBe(true);
    });

    it("estado 'otro-disco' -> oferta 0 GB", () => {
      const resultado = evaluarPruebaEspacio(planBase, "otro-disco", 0);
      const oferta = ofertaTrasMedicion(planBase, resultado);
      expect(oferta.ofertaGb).toBe(0);
      expect(oferta.motivo).toContain("otro disco");
      expect(oferta.recortada).toBe(true);
    });

    it("estado 'sin-imagen' -> oferta 0 GB", () => {
      const resultado = evaluarPruebaEspacio(planBase, "sin-imagen", 0);
      const oferta = ofertaTrasMedicion(planBase, resultado);
      expect(oferta.ofertaGb).toBe(0);
      expect(oferta.motivo).toContain("imagen");
      expect(oferta.recortada).toBe(true);
    });

    it("estado 'listo' sin discrepancia -> oferta = cuotaGb", () => {
      const resultado = evaluarPruebaEspacio(planBase, "listo", 100);
      const oferta = ofertaTrasMedicion(planBase, resultado);
      expect(oferta.ofertaGb).toBe(planBase.cuotaGb);
      expect(oferta.recortada).toBe(false);
    });

    it("estado 'listo' con discrepancia -> oferta recortada al mínimo de (medido - reserva, cuotaGb)", () => {
      const resultado = evaluarPruebaEspacio(planBase, "listo", 80);
      const oferta = ofertaTrasMedicion(planBase, resultado);
      expect(oferta.ofertaGb).toBe(50); // min(80 - 10, 50) = 50 (igual a cuotaGb, no recortada)
      expect(oferta.recortada).toBe(false);
      expect(oferta.motivo).toContain("discrepancia");
    });

    it("último GB reservado: si medido - reserva <= 0 -> oferta 0", () => {
      const planPequeño: PlanPruebaEspacio = { medioId: "m1", declaradoGb: 15, reservaGb: 10, cuotaGb: 5 };
      const resultado = evaluarPruebaEspacio(planPequeño, "listo", 10);
      const oferta = ofertaTrasMedicion(planPequeño, resultado);
      expect(oferta.ofertaGb).toBe(0);
      expect(oferta.motivo).toContain("reserva");
    });

    it("último GB reservado: si medido - reserva = 1 -> oferta 1 GB (el último disponible)", () => {
      const planPequeño: PlanPruebaEspacio = { medioId: "m1", declaradoGb: 15, reservaGb: 10, cuotaGb: 5 };
      const resultado = evaluarPruebaEspacio(planPequeño, "listo", 11);
      const oferta = ofertaTrasMedicion(planPequeño, resultado);
      expect(oferta.ofertaGb).toBe(1);
      expect(oferta.recortada).toBe(true);
    });

    it("oferta nunca supera cuotaGb aunque medido sea mayor", () => {
      const planGrande: PlanPruebaEspacio = { medioId: "m1", declaradoGb: 200, reservaGb: 10, cuotaGb: 50 };
      const resultado = evaluarPruebaEspacio(planGrande, "listo", 200);
      const oferta = ofertaTrasMedicion(planGrande, resultado);
      expect(oferta.ofertaGb).toBe(50);
    });
  });
});