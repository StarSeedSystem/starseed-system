import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import type {
  CategoriaProduccion,
  EtapaProduccion,
  EstadoProduccion,
  FaseProduccion,
} from "../capas-personales";
import {
  CATEGORIAS_PRODUCCION,
  ETAPAS_PRODUCCION,
  obtenerProximaEtapa,
  casosPorEstado,
  casosPorCategoria,
  estaSinRed,
  type HistorialEntrada,
  type ProduccionStarSeed,
  type ProduccionStarSeedIndex,
  type CapaPersonal,
  cargarDesdeNeuronas,
  obtenerEnlacesPublicos,
  fetchCapaFromNeuron,
  getProduccionIndex,
  getDriveLinksForProduccion,
  etiquetaEstado,
  ETAPA_LABELS,
  CATEGORIA_LABELS,
  ESTADO_LABELS,
  FASE_LABELS,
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
        categoria: "banco-ideas" as const,
        etapas: [] as EtapaProduccion[],
        estado: "en-trabajo" as EstadoProduccion,
        fase: 0 as FaseProduccion,
        hay: true,
        falta: [] as string[],
        historial: [] as { fecha: string; que: string; de: string; prueba: string }[],
      };
      expect(obtenerProximaEtapa(item)).toBe("01-guion");
    });

    it("debe devolver la siguiente etapa después de '01-guion'", () => {
      const item: ProduccionStarSeed = {
        id: "test-2",
        nombre: "Test",
        categoria: "banco-ideas" as const,
        etapas: ["01-guion" as EtapaProduccion],
        estado: "en-trabajo" as EstadoProduccion,
        fase: 1 as FaseProduccion,
        hay: true,
        falta: [] as string[],
        historial: [] as { fecha: string; que: string; de: string; prueba: string }[],
      };
      expect(obtenerProximaEtapa(item)).toBe("02-storyboard");
    });

    it("debe devolver null si ya está en la última etapa", () => {
      const item: ProduccionStarSeed = {
        id: "test-3",
        nombre: "Test",
        categoria: "banco-ideas" as const,
        etapas: [...ETAPAS_PRODUCCION],
        estado: "listo" as EstadoProduccion,
        fase: 5 as FaseProduccion,
        hay: true,
        falta: [] as string[],
        historial: [] as { fecha: string; que: string; de: string; prueba: string }[],
      };
      expect(obtenerProximaEtapa(item)).toBe(null);
    });
  });

  describe("casosPorEstado", () => {
    const casos: ProduccionStarSeed[] = [
      {
        id: "1",
        nombre: "Caso 1",
        categoria: "peliculas" as const,
        etapas: [] as EtapaProduccion[],
        estado: "en-trabajo" as EstadoProduccion,
        fase: 1 as FaseProduccion,
        hay: true,
        falta: [] as string[],
        historial: [] as { fecha: string; que: string; de: string; prueba: string }[],
      },
      {
        id: "2",
        nombre: "Caso 2",
        categoria: "peliculas" as const,
        etapas: [] as EtapaProduccion[],
        estado: "listo" as EstadoProduccion,
        fase: 3 as FaseProduccion,
        hay: true,
        falta: [] as string[],
        historial: [] as { fecha: string; que: string; de: string; prueba: string }[],
      },
      {
        id: "3",
        nombre: "Caso 3",
        categoria: "explicativos" as const,
        etapas: [] as EtapaProduccion[],
        estado: "en-trabajo" as EstadoProduccion,
        fase: 1 as FaseProduccion,
        hay: true,
        falta: [] as string[],
        historial: [] as { fecha: string; que: string; de: string; prueba: string }[],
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
        categoria: "peliculas" as const,
        etapas: [] as EtapaProduccion[],
        estado: "en-trabajo" as EstadoProduccion,
        fase: 1 as FaseProduccion,
        hay: true,
        falta: [] as string[],
        historial: [] as { fecha: string; que: string; de: string; prueba: string }[],
      },
      {
        id: "2",
        nombre: "Caso 2",
        categoria: "peliculas" as const,
        etapas: [] as EtapaProduccion[],
        estado: "listo" as EstadoProduccion,
        fase: 3 as FaseProduccion,
        hay: true,
        falta: [] as string[],
        historial: [] as { fecha: string; que: string; de: string; prueba: string }[],
      },
      {
        id: "3",
        nombre: "Caso 3",
        categoria: "explicativos" as const,
        etapas: [] as EtapaProduccion[],
        estado: "en-trabajo" as EstadoProduccion,
        fase: 1 as FaseProduccion,
        hay: true,
        falta: [] as string[],
        historial: [] as { fecha: string; que: string; de: string; prueba: string }[],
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
        categoria: "banco-ideas" as const,
        etapas: [] as EtapaProduccion[],
        estado: "en-espera" as EstadoProduccion,
        fase: 0 as FaseProduccion,
        hay: false,
        falta: [] as string[],
        historial: [] as { fecha: string; que: string; de: string; prueba: string }[],
      };
      expect(estaSinRed(item)).toBe(true);
    });

    it("debe devolver false si hay es true", () => {
      const item: ProduccionStarSeed = {
        id: "test",
        nombre: "Test",
        categoria: "banco-ideas" as const,
        etapas: [] as EtapaProduccion[],
        estado: "listo" as EstadoProduccion,
        fase: 0 as FaseProduccion,
        hay: true,
        falta: [] as string[],
        historial: [] as { fecha: string; que: string; de: string; prueba: string }[],
      };
      expect(estaSinRed(item)).toBe(false);
    });
  });

  describe("ETAPA_LABELS", () => {
    it("debe tener etiquetas para todas las etapas", () => {
      expect(ETAPA_LABELS).toHaveLength(ETAPAS_PRODUCCION.length);
      ETAPAS_PRODUCCION.forEach((etapa, i) => {
        expect(ETAPA_LABELS[i]).toBeDefined();
        expect(typeof ETAPA_LABELS[i]).toBe("string");
        expect(ETAPA_LABELS[i].length).toBeGreaterThan(0);
      });
    });

    it("debe tener etiquetas legibles en español", () => {
      expect(ETAPA_LABELS[0]).toBe("Ficha y plan");
      expect(ETAPA_LABELS[1]).toBe("Guion");
      expect(ETAPA_LABELS[9]).toBe("Publicación y difusión");
    });
  });

  describe("CATEGORIA_LABELS", () => {
    it("debe tener etiquetas para todas las categorías", () => {
      expect(CATEGORIA_LABELS).toHaveLength(CATEGORIAS_PRODUCCION.length);
      CATEGORIAS_PRODUCCION.forEach((cat, i) => {
        expect(CATEGORIA_LABELS[i]).toBeDefined();
        expect(typeof CATEGORIA_LABELS[i]).toBe("string");
        expect(CATEGORIA_LABELS[i].length).toBeGreaterThan(0);
      });
    });

    it("debe tener etiquetas legibles en español", () => {
      expect(CATEGORIA_LABELS[0]).toBe("Películas y ensayos");
      expect(CATEGORIA_LABELS[1]).toBe("Explicativos del OS y la marca");
      expect(CATEGORIA_LABELS[5]).toBe("Banco de ideas");
    });
  });

  describe("ESTADO_LABELS", () => {
    it("debe tener etiquetas para todos los estados", () => {
      const estados: EstadoProduccion[] = ["listo", "en-trabajo", "en-espera", "pausa", "descartado"];
      estados.forEach((estado) => {
        expect(ESTADO_LABELS[estado]).toBeDefined();
        expect(typeof ESTADO_LABELS[estado]).toBe("string");
      });
    });

    it("debe incluir emojis y texto en español", () => {
      expect(ESTADO_LABELS["listo"]).toContain("✅");
      expect(ESTADO_LABELS["en-trabajo"]).toContain("🔄");
      expect(ESTADO_LABELS["en-espera"]).toContain("🟡");
      expect(ESTADO_LABELS["pausa"]).toContain("⏸");
      expect(ESTADO_LABELS["descartado"]).toContain("❌");
    });
  });

  describe("FASE_LABELS", () => {
    it("debe tener etiquetas para las 6 fases (0-5)", () => {
      for (let i = 0; i <= 5; i++) {
        expect(FASE_LABELS[i as FaseProduccion]).toBeDefined();
        expect(typeof FASE_LABELS[i as FaseProduccion]).toBe("string");
      }
    });

    it("debe mostrar barra de progreso visual", () => {
      expect(FASE_LABELS[0]).toContain("█░░░░░");
      expect(FASE_LABELS[5]).toContain("██████");
    });
  });

  describe("etiquetaEstado", () => {
    it("debe devolver la etiqueta correcta para cada estado", () => {
      expect(etiquetaEstado("listo")).toBe(ESTADO_LABELS["listo"]);
      expect(etiquetaEstado("en-trabajo")).toBe(ESTADO_LABELS["en-trabajo"]);
      expect(etiquetaEstado("en-espera")).toBe(ESTADO_LABELS["en-espera"]);
      expect(etiquetaEstado("pausa")).toBe(ESTADO_LABELS["pausa"]);
      expect(etiquetaEstado("descartado")).toBe(ESTADO_LABELS["descartado"]);
    });

    it("debe devolver el estado original si no existe en ESTADO_LABELS", () => {
      expect(etiquetaEstado("desconocido")).toBe("desconocido");
    });
  });

  describe("fetchCapaFromNeuron", () => {
    const mockCapaIndex: ProduccionStarSeedIndex = {
      casos: [
        {
          id: "caso-1",
          nombre: "Proyecto de prueba",
          categoria: "peliculas",
          etapas: ["00-ficha", "01-guion"],
          estado: "en-trabajo",
          fase: 1,
          hay: true,
          falta: ["storyboard"],
          historial: [{ fecha: "2026-01-15", que: "Guion aprobado", de: "Maggasukha", prueba: "doc" }],
          driveLink: "https://drive.google.com/drive/folders/abc123",
          maggaboxLink: "file:///StarSeed-almacen/capas_privadas/maggasukha/produccion-starseed/peliculas/#01-proyecto/01-guion",
          higgsfieldLink: "https://higgsfield.ai/projects/xyz",
          ficha: "Ficha completa en Drive",
          guion: "Guion v2 aprobado",
        },
      ],
      capa: ["neurona"],
      actualizado: "2026-01-15T10:00:00.000Z",
    };

    beforeEach(() => {
      vi.resetAllMocks();
    });

    it("debe obtener el índice desde la neurona cuando responde correctamente", async () => {
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => mockCapaIndex,
      });

      const resultado = await fetchCapaFromNeuron("http://neurona.local:3000");

      expect(global.fetch).toHaveBeenCalledWith("http://neurona.local:3000/capa.json", expect.any(Object));
      expect(resultado).toEqual(mockCapaIndex);
    });

    it("debe devolver índice vacío si la neurona no responde (404)", async () => {
      global.fetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 404,
      });

      const resultado = await fetchCapaFromNeuron("http://neurona.local:3000");

      expect(resultado.casos).toHaveLength(0);
      expect(resultado.capa).toEqual(["neurona"]);
    });

    it("debe devolver índice vacío si la neurona tarda demasiado (timeout)", async () => {
      global.fetch = vi.fn().mockImplementation(() => new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), 100)));

      const resultado = await fetchCapaFromNeuron("http://neurona.local:3000", { timeoutMs: 50 });

      expect(resultado.casos).toHaveLength(0);
      expect(resultado.capa).toEqual(["neurona"]);
    });

    it("debe devolver índice vacío si hay error de red", async () => {
      global.fetch = vi.fn().mockRejectedValue(new Error("Network error"));

      const resultado = await fetchCapaFromNeuron("http://neurona.local:3000");

      expect(resultado.casos).toHaveLength(0);
      expect(resultado.capa).toEqual(["neurona"]);
    });

    it("debe filtrar por categoría si se proporciona", async () => {
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => mockCapaIndex,
      });

      const resultado = await fetchCapaFromNeuron("http://neurona.local:3000", { categoria: "peliculas" });

      expect(resultado.casos).toHaveLength(1);
      expect(resultado.casos[0].categoria).toBe("peliculas");
    });

    it("debe devolver array vacío si la categoría no coincide", async () => {
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => mockCapaIndex,
      });

      const resultado = await fetchCapaFromNeuron("http://neurona.local:3000", { categoria: "explicativos" });

      expect(resultado.casos).toHaveLength(0);
    });
  });

  describe("getDriveLinksForProduccion", () => {
    it("debe devolver enlaces de Drive para los casos conocidos", async () => {
      const enlaces = await getDriveLinksForProduccion();

      expect(enlaces).toBeDefined();
      expect(Array.isArray(enlaces)).toBe(true);
      expect(enlaces.length).toBeGreaterThan(0);
      enlaces.forEach((enlace) => {
        expect(enlace.id).toBeDefined();
        expect(enlace.nombre).toBeDefined();
        expect(enlace.categoria).toBeDefined();
        expect(enlace.driveLink).toBeDefined();
        expect(enlace.driveLink).toMatch(/^https:\/\/drive\.google\.com/);
      });
    });

    it("debe incluir las 12 proyectos base de la estructura", async () => {
      const enlaces = await getDriveLinksForProduccion();

      const ids = enlaces.map((e) => e.id).sort();
      expect(ids).toContain("01");
      expect(ids).toContain("02");
      expect(ids).toContain("03");
      expect(ids).toContain("04");
      expect(ids).toContain("05");
      expect(ids).toContain("06");
      expect(ids).toContain("07");
      expect(ids).toContain("08");
      expect(ids).toContain("09");
      expect(ids).toContain("10");
      expect(ids).toContain("11");
      expect(ids).toContain("12");
    });
  });

  describe("getProduccionIndex", () => {
    const mockCapaIndex: ProduccionStarSeedIndex = {
      casos: [
        {
          id: "caso-1",
          nombre: "Proyecto desde neurona",
          categoria: "peliculas",
          etapas: ["00-ficha", "01-guion"],
          estado: "en-trabajo",
          fase: 1,
          hay: true,
          falta: ["storyboard"],
          historial: [],
          driveLink: "https://drive.google.com/drive/folders/neurona123",
        },
      ],
      capa: ["neurona"],
      actualizado: "2026-01-15T10:00:00.000Z",
    };

    beforeEach(() => {
      vi.resetAllMocks();
    });

    it("debe usar datos de la neurona y combinar con enlaces de Drive para casos faltantes", async () => {
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => mockCapaIndex,
      });

      const resultado = await getProduccionIndex("http://neurona.local:3000");

      expect(resultado.casos.length).toBeGreaterThanOrEqual(13);
      const casoNeurona = resultado.casos.find((c) => c.id === "caso-1");
      expect(casoNeurona).toBeDefined();
      expect(casoNeurona?.nombre).toBe("Proyecto desde neurona");
      expect(resultado.capa).toContain("neurona");
      expect(resultado.capa).toContain("drive-fallback");
    });

    it("debe caer a enlaces de Drive si la neurona no responde", async () => {
      global.fetch = vi.fn().mockRejectedValue(new Error("Neurona offline"));

      const resultado = await getProduccionIndex("http://neurona.local:3000");

      expect(resultado.casos.length).toBeGreaterThan(0);
      expect(resultado.capa).toContain("drive-fallback");
      resultado.casos.forEach((caso) => {
        expect(caso.driveLink).toBeDefined();
        expect(caso.driveLink).toMatch(/^https:\/\/drive\.google\.com/);
      });
    });

    it("debe marcar casos sin datos de neurona como 'en desarrollo'", async () => {
      global.fetch = vi.fn().mockRejectedValue(new Error("Neurona offline"));

      const resultado = await getProduccionIndex("http://neurona.local:3000");

      const casoEnDesarrollo = resultado.casos.find((c) => c.estado === "en-espera" && c.fase === 0);
      expect(casoEnDesarrollo).toBeDefined();
      expect(casoEnDesarrollo?.falta).toContain("en desarrollo");
    });

    it("debe combinar datos de neurona con enlaces de Drive para casos faltantes", async () => {
      const partialCapaIndex: ProduccionStarSeedIndex = {
        casos: [
          {
            id: "caso-1",
            nombre: "Solo en neurona",
            categoria: "peliculas",
            etapas: ["00-ficha"],
            estado: "en-trabajo",
            fase: 1,
            hay: true,
            falta: [],
            historial: [],
            driveLink: "https://drive.google.com/drive/folders/neurona123",
          },
        ],
        capa: ["neurona"],
        actualizado: "2026-01-15T10:00:00.000Z",
      };

      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => partialCapaIndex,
      });

      const resultado = await getProduccionIndex("http://neurona.local:3000");

      expect(resultado.casos.length).toBeGreaterThanOrEqual(1);
      const casoNeurona = resultado.casos.find((c) => c.id === "caso-1");
      expect(casoNeurona).toBeDefined();
      expect(casoNeurona?.nombre).toBe("Solo en neurona");
    });
  });

  describe("cargarDesdeNeuronas (integración)", () => {
    beforeEach(() => {
      vi.resetAllMocks();
    });

    it("debe llamar a fetch con la URL base correcta", async () => {
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ casos: [], capa: ["neurona"], actualizado: new Date().toISOString() }),
      });

      await cargarDesdeNeuronas("http://neurona.local:3000");

      expect(global.fetch).toHaveBeenCalledWith("http://neurona.local:3000/capa.json");
    });

    it("debe filtrar por categoría cuando se proporciona", async () => {
      const mockData = {
        casos: [
          { id: "1", nombre: "Peli", categoria: "peliculas", etapas: [], estado: "en-espera" as const, fase: 0, hay: false, falta: [], historial: [] },
          { id: "2", nombre: "Explicativo", categoria: "explicativos", etapas: [], estado: "en-espera" as const, fase: 0, hay: false, falta: [], historial: [] },
        ],
        capa: ["neurona"],
        actualizado: new Date().toISOString(),
      };

      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => mockData,
      });

      const resultado = await cargarDesdeNeuronas("http://neurona.local:3000", "peliculas");

      expect(resultado.casos).toHaveLength(1);
      expect(resultado.casos[0].categoria).toBe("peliculas");
    });
  });

  describe("obtenerEnlacesPublicos (integración)", () => {
    it("debe devolver array vacío si falla la consulta", async () => {
      const resultado = await obtenerEnlacesPublicos("categoria-inexistente");
      expect(Array.isArray(resultado)).toBe(true);
      expect(resultado).toHaveLength(0);
    });
  });
});
