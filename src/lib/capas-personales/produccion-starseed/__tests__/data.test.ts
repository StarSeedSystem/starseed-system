import { describe, it, expect } from "vitest";
import {
  getCapaProduccionIndex,
  getCasoById,
  getCasosByCategoria,
  getAllCasos,
  PROYECTOS_POR_CATEGORIA,
} from "../data";
import type { CasoProduccion, CategoriaProduccion } from "../types";

describe("Producción StarSeed — Datos", () => {
  describe("getAllCasos", () => {
    it("devuelve 12 casos base", () => {
      const casos = getAllCasos();
      expect(casos).toHaveLength(12);
    });

    it("los casos tienen numeración del 1 al 12", () => {
      const casos = getAllCasos();
      const numeros = casos.map((c) => c.numero).sort((a, b) => a - b);
      expect(numeros).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    });

    it("cada caso tiene todos los campos requeridos", () => {
      const casos = getAllCasos();
      for (const caso of casos) {
        expect(caso.id).toBeTruthy();
        expect(caso.numero).toBeGreaterThan(0);
        expect(caso.nombre).toBeTruthy();
        expect(caso.categoria).toBeTruthy();
        expect(caso.fase).toBeGreaterThanOrEqual(0);
        expect(caso.fase).toBeLessThanOrEqual(5);
        expect(["✅", "🟡", "🔄", "⏸", "en-desarrollo"]).toContain(caso.estado);
        expect(caso.siguientePaso).toBeTruthy();
        expect(Array.isArray(caso.hay)).toBe(true);
        expect(Array.isArray(caso.falta)).toBe(true);
        expect(Array.isArray(caso.historial)).toBe(true);
        expect(caso.drive.carpetaId).toBeTruthy();
        expect(caso.drive.url).toMatch(/^https:\/\/drive\.google\.com/);
        expect(caso.maggabox.ruta).toBeTruthy();
        expect(caso.higgsfield.proyectoId).toBeTruthy();
        expect(caso.higgsfield.carpetaId).toBeTruthy();
        expect(typeof caso.ficha.existe).toBe("boolean");
        expect(typeof caso.guion.existe).toBe("boolean");
        expect(typeof caso.indice.existe).toBe("boolean");
      }
    });
  });

  describe("getCasoById", () => {
    it("encuentra caso existente por id", () => {
      const caso = getCasoById("caso-01");
      expect(caso).toBeDefined();
      expect(caso?.numero).toBe(1);
      expect(caso?.nombre).toBe("Identidad En Movimiento");
    });

    it("devuelve undefined para id inexistente", () => {
      const caso = getCasoById("caso-999");
      expect(caso).toBeUndefined();
    });
  });

  describe("getCasosByCategoria", () => {
    it("filtra correctamente por categoría", () => {
      const casosPeliculas = getCasosByCategoria("1-peliculas-ensayos");
      expect(casosPeliculas.length).toBeGreaterThan(0);
      for (const caso of casosPeliculas) {
        expect(caso.categoria).toBe("1-peliculas-ensayos");
      }
    });

    it("devuelve array vacío para categoría sin casos", () => {
      const casos = getCasosByCategoria("6-banco-ideas");
      expect(casos).toHaveLength(0);
    });
  });

  describe("getCapaProduccionIndex", () => {
    it("genera índice con versión y timestamp", () => {
      const index = getCapaProduccionIndex();
      expect(index.version).toBe("1.0.0");
      expect(index.actualizado).toBeTruthy();
      expect(new Date(index.actualizado).getTime()).not.toBeNaN();
    });

    it("incluye todas las 7 categorías", () => {
      const index = getCapaProduccionIndex();
      expect(index.categorias).toHaveLength(7);
    });

    it("resumenCasos tiene 12 entradas", () => {
      const index = getCapaProduccionIndex();
      expect(index.resumenCasos).toHaveLength(12);
    });

    it("cada resumen tiene campos esenciales sin datos privados", () => {
      const index = getCapaProduccionIndex();
      for (const resumen of index.resumenCasos) {
        expect(resumen.id).toBeTruthy();
        expect(resumen.numero).toBeGreaterThan(0);
        expect(resumen.nombre).toBeTruthy();
        expect(resumen.categoria).toBeTruthy();
        expect(resumen.fase).toBeGreaterThanOrEqual(0);
        expect(["✅", "🟡", "🔄", "⏸", "en-desarrollo"]).toContain(resumen.estado);
        expect(resumen.siguientePaso).toBeTruthy();
        expect(resumen.driveUrl).toMatch(/^https:\/\/drive\.google\.com/);
        expect(resumen.maggaboxRuta).toBeTruthy();
        expect(resumen.higgsfieldProyectoId).toBeTruthy();
        expect(typeof resumen.fichaExiste).toBe("boolean");
        expect(typeof resumen.guionExiste).toBe("boolean");

        // No debe haber datos privados
        expect(resumen).not.toHaveProperty("hay");
        expect(resumen).not.toHaveProperty("falta");
        expect(resumen).not.toHaveProperty("historial");
        expect(resumen).not.toHaveProperty("ficha.url");
        expect(resumen).not.toHaveProperty("guion.url");
        expect(resumen).not.toHaveProperty("indice.url");
      }
    });
  });

  describe("PROYECTOS_POR_CATEGORIA", () => {
    it("tiene 7 entradas (una por categoría)", () => {
      expect(PROYECTOS_POR_CATEGORIA).toHaveLength(7);
    });

    it("cada categoría tiene label, icon, descripcion y proyectos", () => {
      for (const cat of PROYECTOS_POR_CATEGORIA) {
        expect(cat.label).toBeTruthy();
        expect(cat.icon).toBeTruthy();
        expect(cat.descripcion).toBeTruthy();
        expect(Array.isArray(cat.proyectos)).toBe(true);
      }
    });

    it("el total de proyectos suma 12", () => {
      const total = PROYECTOS_POR_CATEGORIA.reduce((sum, cat) => sum + cat.proyectos.length, 0);
      expect(total).toBe(12);
    });
  });

  describe("Casos específicos — validación de datos portados", () => {
    it("Caso #1: Identidad En Movimiento — fase 4, en progreso", () => {
      const caso = getCasoById("caso-01");
      expect(caso?.numero).toBe(1);
      expect(caso?.fase).toBe(4);
      expect(caso?.estado).toBe("🔄");
      expect(caso?.ficha.existe).toBe(true);
      expect(caso?.guion.existe).toBe(true);
    });

    it("Caso #3: Génesis del Símbolo — completado ✅", () => {
      const caso = getCasoById("caso-03");
      expect(caso?.numero).toBe(3);
      expect(caso?.fase).toBe(5);
      expect(caso?.estado).toBe("✅");
    });

    it("Caso #6: El Diamante — en desarrollo", () => {
      const caso = getCasoById("caso-06");
      expect(caso?.numero).toBe(6);
      expect(caso?.estado).toBe("en-desarrollo");
      expect(caso?.ficha.existe).toBe(false);
    });

    it("Caso #10: Canal de Producción — categoría alcance, fase 2", () => {
      const caso = getCasoById("caso-10");
      expect(caso?.numero).toBe(10);
      expect(caso?.categoria).toBe("5-alcance-comunidad");
      expect(caso?.fase).toBe(2);
    });
  });
});