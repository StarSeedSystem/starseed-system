import { describe, it, expect, vi, afterEach } from "vitest";
import type { FaseProduccion } from "../capas-personales";
import {
  CATEGORIAS_PRODUCCION,
  ETAPAS_PRODUCCION,
  obtenerProximaEtapa,
  casosPorEstado,
  casosPorCategoria,
  estaSinRed,
  type EtapaProduccion,
  type HistorialEntrada,
  type ProduccionStarSeed,
} from "../capas-personales";

describe("capas-personales", () => {
  describe("CATEGORIAS_PRODUCCION", () => {
    it("debe tener 6 categorías", () => {
      expect(CATEGORIAS_PRODUCCION).toHaveLength(6);
    });

    it("debe incluir las categorías principales", () => {
      expect(CATEGORIAS_PRODUCCION).toContain("peliculas");
      expect(CATEGORIAS_PRODUCCION).toContain("explicativos");
      expect(CATEGORIAS_PRODUCCION).toContain("redes");
      expect(CATEGORIAS_PRODUCCION).toContain("identidad");
      expect(CATEGORIAS_PRODUCCION).toContain("alcance");
      expect(CATEGORIAS_PRODUCCION).toContain("banco-ideas");
    });
  });

  describe("ETAPAS_PRODUCCION", () => {
    it("debe tener 10 etapas", () => {
      expect(ETAPAS_PRODUCCION).toHaveLength(10);
    });

    it("debe incluir las etapas en orden correcto", () => {
      expect(ETAPAS_PRODUCCION[0]).toBe("00-ficha");
      expect(ETAPAS_PRODUCCION[1]).toBe("01-guion");
      expect(ETAPAS_PRODUCCION[ETAPAS_PRODUCCION.length - 1]).toBe("09-publicacion");
    });
  });

  describe("obtenerProximaEtapa", () => {
    it("debe devolver '01-guion' si no hay etapas completadas", () => {
      const item: ProduccionStarSeed = {
        id: "test-1",
        nombre: "Test",
        categoria: "banco-ideas",
        etapas: [],
        estado: "en-trabajo",
        fase: 0,
        hay: true,
        falta: [],
        historial: [],
      };
      expect(obtenerProximaEtapa(item)).toBe("01-guion");
    });

    it("debe devolver la siguiente etapa después de '01-guion'", () => {
      const item: ProduccionStarSeed = {
        id: "test-2",
        nombre: "Test",
        categoria: "banco-ideas",
        etapas: ["01-guion"],
        estado: "en-trabajo",
        fase: 1,
        hay: true,
        falta: [],
        historial: [],
      };
      expect(obtenerProximaEtapa(item)).toBe("02-storyboard");
    });

    it("debe devolver null si ya está en la última etapa", () => {
      const item: ProduccionStarSeed = {
        id: "test-3",
        nombre: "Test",
        categoria: "banco-ideas",
        etapas: ETAPAS_PRODUCCION,
        estado: "listo",
        fase: 5,
        hay: true,
        falta: [],
        historial: [],
      };
      expect(obtenerProximaEtapa(item)).toBe(null);
    });
  });

  describe("casosPorEstado", () => {
    const casos: ProduccionStarSeed[] = [
      {
        id: "1",
        nombre: "Caso 1",
        categoria: "peliculas",
        etapas: [],
        estado: "en-trabajo",
        fase: 1,
        hay: true,
        falta: [],
        historial: [],
      },
      {
        id: "2",
        nombre: "Caso 2",
        categoria: "peliculas",
        etapas: [],
        estado: "listo",
        fase: 3,
        hay: true,
        falta: [],
        historial: [],
      },
      {
        id: "3",
        nombre: "Caso 3",
        categoria: "explicativos",
        etapas: [],
        estado: "en-trabajo",
        fase: 1,
        hay: true,
        falta: [],
        historial: [],
      },
    ];

    it("debe filtrar casos por estado 'en-trabajo'", () => {
      const resultado = casosPorEstado(casos, "en-trabajo");
      expect(resultado).toHaveLength(2);
      expect(resultado.map((c) => c.id)).toEqual(["1", "3"]);
    });

    it("debe filtrar casos por estado 'listo'", () => {
      const resultado = casosPorEstado(casos, "listo");
      expect(resultado).toHaveLength(1);
      expect(resultado[0].id).toBe("2");
    });

    it("debe devolver array vacío si no hay coincidencias", () => {
      const resultado = casosPorEstado(casos, "descartado");
      expect(resultado).toHaveLength(0);
    });
  });

  describe("casosPorCategoria", () => {
    const casos: ProduccionStarSeed[] = [
      {
        id: "1",
        nombre: "Caso 1",
        categoria: "peliculas",
        etapas: [],
        estado: "en-trabajo",
        fase: 1,
        hay: true,
        falta: [],
        historial: [],
      },
      {
        id: "2",
        nombre: "Caso 2",
        categoria: "peliculas",
        etapas: [],
        estado: "listo",
        fase: 3,
        hay: true,
        falta: [],
        historial: [],
      },
      {
        id: "3",
        nombre: "Caso 3",
        categoria: "explicativos",
        etapas: [],
        estado: "en-trabajo",
        fase: 1,
        hay: true,
        falta: [],
        historial: [],
      },
    ];

    it("debe filtrar casos por categoría 'peliculas'", () => {
      const resultado = casosPorCategoria(casos, "peliculas");
      expect(resultado).toHaveLength(2);
      expect(resultado.map((c) => c.id)).toEqual(["1", "2"]);
    });

    it("debe filtrar casos por categoría 'explicativos'", () => {
      const resultado = casosPorCategoria(casos, "explicativos");
      expect(resultado).toHaveLength(1);
      expect(resultado[0].id).toBe("3");
    });
  });

  describe("estaSinRed", () => {
    it("debe devolver true si hay es false", () => {
      const item: ProduccionStarSeed = {
        id: "test",
        nombre: "Test",
        categoria: "banco-ideas",
        etapas: [],
        estado: "en-espera",
        fase: 0,
        hay: false,
        falta: [],
        historial: [],
      };
      expect(estaSinRed(item)).toBe(true);
    });

    it("debe devolver false si hay es true", () => {
      const item: ProduccionStarSeed = {
        id: "test",
        nombre: "Test",
        categoria: "banco-ideas",
        etapas: [],
        estado: "listo",
        fase: 0,
        hay: true,
        falta: [],
        historial: [],
      };
      expect(estaSinRed(item)).toBe(false);
    });
  });
});