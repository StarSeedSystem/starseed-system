import { describe, it, expect } from "vitest";
import {
  CATEGORIAS_PRODUCCION,
  ETAPAS_PROYECTO,
  ETAPAS_ALCANCE,
  getEtapasParaCategoria,
  estadoOrden,
  faseLabel,
  barraFase,
} from "../types";

describe("Producción StarSeed — Tipos y utilidades", () => {
  describe("CATEGORIAS_PRODUCCION", () => {
    it("tiene 7 categorías definidas", () => {
      expect(CATEGORIAS_PRODUCCION).toHaveLength(7);
    });

    it("incluye todas las categorías esperadas", () => {
      const ids = CATEGORIAS_PRODUCCION.map((c) => c.id);
      expect(ids).toContain("0-indice-tablero");
      expect(ids).toContain("1-peliculas-ensayos");
      expect(ids).toContain("2-explicativos-os-marca");
      expect(ids).toContain("3-redes-piezas-cortas");
      expect(ids).toContain("4-identidad-personajes");
      expect(ids).toContain("5-alcance-comunidad");
      expect(ids).toContain("6-banco-ideas");
    });

    it("cada categoría tiene label, icon y descripcion", () => {
      for (const cat of CATEGORIAS_PRODUCCION) {
        expect(cat.label).toBeTruthy();
        expect(cat.icon).toBeTruthy();
        expect(cat.descripcion).toBeTruthy();
      }
    });
  });

  describe("ETAPAS_PROYECTO", () => {
    it("tiene 10 etapas estándar", () => {
      expect(ETAPAS_PROYECTO).toHaveLength(10);
    });

    it("están ordenadas por orden numérico", () => {
      for (let i = 0; i < ETAPAS_PROYECTO.length - 1; i++) {
        expect(ETAPAS_PROYECTO[i].orden).toBeLessThan(ETAPAS_PROYECTO[i + 1].orden);
      }
    });

    it("la primera es '00-ficha-plan' y la última '09-publicacion-difusion'", () => {
      expect(ETAPAS_PROYECTO[0].id).toBe("00-ficha-plan");
      expect(ETAPAS_PROYECTO[9].id).toBe("09-publicacion-difusion");
    });
  });

  describe("ETAPAS_ALCANCE", () => {
    it("tiene 4 etapas para la categoría de alcance", () => {
      expect(ETAPAS_ALCANCE).toHaveLength(4);
    });

    it("usa etapas específicas de alcance", () => {
      const ids = ETAPAS_ALCANCE.map((e) => e.id);
      expect(ids).toContain("00-ficha-plan");
      expect(ids).toContain("01-investigacion-canal");
      expect(ids).toContain("02-mensajes");
      expect(ids).toContain("03-respuestas-seguimiento");
    });
  });

  describe("getEtapasParaCategoria", () => {
    it("devuelve ETAPAS_ALCANCE para la categoría 5-alcance-comunidad", () => {
      const etapas = getEtapasParaCategoria("5-alcance-comunidad");
      expect(etapas).toBe(ETAPAS_ALCANCE);
    });

    it("devuelve ETAPAS_PROYECTO para las demás categorías", () => {
      const etapas = getEtapasParaCategoria("1-peliculas-ensayos");
      expect(etapas).toBe(ETAPAS_PROYECTO);
    });
  });

  describe("estadoOrden", () => {
    it("ordena ✅ primero (0)", () => {
      expect(estadoOrden("✅")).toBe(0);
    });

    it("ordena 🔄 segundo (1)", () => {
      expect(estadoOrden("🔄")).toBe(1);
    });

    it("ordena 🟡 tercero (2)", () => {
      expect(estadoOrden("🟡")).toBe(2);
    });

    it("ordena ⏸ cuarto (3)", () => {
      expect(estadoOrden("⏸")).toBe(3);
    });

    it("ordena en-desarrollo último (4)", () => {
      expect(estadoOrden("en-desarrollo")).toBe(4);
    });
  });

  describe("faseLabel", () => {
    it("genera etiqueta correcta para cada fase", () => {
      expect(faseLabel(0)).toBe("Fase 0/5");
      expect(faseLabel(3)).toBe("Fase 3/5");
      expect(faseLabel(5)).toBe("Fase 5/5");
    });
  });

  describe("barraFase", () => {
    it("genera barra visual con caracteres correctos", () => {
      expect(barraFase(0)).toBe("[░░░░░]");
      expect(barraFase(3)).toBe("[███░░]");
      expect(barraFase(5)).toBe("[█████]");
    });

    it("siempre tiene 5 caracteres entre corchetes", () => {
      for (let i = 0; i <= 5; i++) {
        const barra = barraFase(i);
        expect(barra.length).toBe(7); // [ + 5 chars + ]
        expect(barra[0]).toBe("[");
        expect(barra[6]).toBe("]");
      }
    });
  });
});