import { describe, it, expect } from "vitest";
import {
  ModeloMetadato,
  EstadisticasCatalogo,
  gestionarMetadatos,
  filtrarPorRam,
  verificarCompatibilidad,
} from "../model-metadata";

describe("ModeloMetadato type", () => {
  it("should have all required fields", () => {
    const modelo: ModeloMetadato = {
      id: "test-1",
      nombre: "Test Model",
      tipo: "llm",
      ramMinGB: 4,
      ramMaxGB: 8,
      version: "1.0.0",
      estado: "activo",
    };
    expect(modelo.id).toBe("test-1");
    expect(modelo.nombre).toBe("Test Model");
    expect(modelo.tipo).toBe("llm");
    expect(modelo.ramMinGB).toBe(4);
    expect(modelo.ramMaxGB).toBe(8);
    expect(modelo.version).toBe("1.0.0");
    expect(modelo.estado).toBe("activo");
  });
});

describe("gestionarMetadatos", () => {
  const catalogo: ModeloMetadato[] = [
    {
      id: "model-1",
      nombre: "Modelo Pequeño",
      tipo: "llm",
      ramMinGB: 2,
      ramMaxGB: 4,
      version: "1.0.0",
      estado: "activo",
    },
    {
      id: "model-2",
      nombre: "Modelo Mediano",
      tipo: "llm",
      ramMinGB: 4,
      ramMaxGB: 8,
      version: "2.0.0",
      estado: "activo",
    },
    {
      id: "model-3",
      nombre: "Modelo Grande",
      tipo: "embedding",
      ramMinGB: 8,
      ramMaxGB: 16,
      version: "1.5.0",
      estado: "deprecado",
    },
    {
      id: "model-4",
      nombre: "Modelo XL",
      tipo: "llm",
      ramMinGB: 16,
      ramMaxGB: 32,
      version: "3.0.0",
      estado: "activo",
    },
  ];

  describe("operación 'listar'", () => {
    it("should return all models when catalog is not empty", () => {
      const resultado = gestionarMetadatos(catalogo, "listar") as ModeloMetadato[];
      expect(resultado).toHaveLength(4);
      expect(resultado).toEqual(catalogo);
    });

    it("should return empty array when catalog is empty", () => {
      const resultado = gestionarMetadatos([], "listar") as ModeloMetadato[];
      expect(resultado).toHaveLength(0);
      expect(resultado).toEqual([]);
    });

    it("should return new array (not mutate original)", () => {
      const resultado = gestionarMetadatos(catalogo, "listar") as ModeloMetadato[];
      expect(resultado).not.toBe(catalogo);
    });
  });

  describe("operación 'filtrarPorRam'", () => {
    it("should return models compatible with available RAM", () => {
      const resultado = gestionarMetadatos(catalogo, "filtrarPorRam", 8) as ModeloMetadato[];
      expect(resultado).toHaveLength(3);
      expect(resultado.map((m) => m.id)).toEqual(["model-1", "model-2", "model-3"]);
    });

    it("should return only models that fit in 4GB RAM", () => {
      const resultado = gestionarMetadatos(catalogo, "filtrarPorRam", 4) as ModeloMetadato[];
      expect(resultado).toHaveLength(2);
      expect(resultado.map((m) => m.id)).toEqual(["model-1", "model-2"]);
    });

    it("should return empty array when no models fit", () => {
      const resultado = gestionarMetadatos(catalogo, "filtrarPorRam", 1) as ModeloMetadato[];
      expect(resultado).toHaveLength(0);
    });

    it("should return empty array for empty catalog", () => {
      const resultado = gestionarMetadatos([], "filtrarPorRam", 8) as ModeloMetadato[];
      expect(resultado).toHaveLength(0);
    });

    it("should handle null/undefined RAM gracefully", () => {
      const resultado = gestionarMetadatos(catalogo, "filtrarPorRam", null as unknown as number) as ModeloMetadato[];
      expect(resultado).toHaveLength(0);
    });
  });

  describe("operación 'verificarCompatibilidad'", () => {
    it("should return true when model fits in available RAM", () => {
      const modelo = catalogo[1]; // Model 2: 4-8 GB
      const resultado = gestionarMetadatos(catalogo, "verificarCompatibilidad", 8, modelo.id) as boolean;
      expect(resultado).toBe(true);
    });

    it("should return false when model exceeds available RAM", () => {
      const modelo = catalogo[3]; // Model 4: 16-32 GB
      const resultado = gestionarMetadatos(catalogo, "verificarCompatibilidad", 8, modelo.id) as boolean;
      expect(resultado).toBe(false);
    });

    it("should return false for non-existent model ID", () => {
      const resultado = gestionarMetadatos(catalogo, "verificarCompatibilidad", 8, "inexistente") as boolean;
      expect(resultado).toBe(false);
    });

    it("should return false for empty catalog", () => {
      const resultado = gestionarMetadatos([], "verificarCompatibilidad", 8, "model-1") as boolean;
      expect(resultado).toBe(false);
    });

    it("should return false when RAM is null/undefined", () => {
      const modelo = catalogo[0];
      const resultado = gestionarMetadatos(catalogo, "verificarCompatibilidad", null as unknown as number, modelo.id) as boolean;
      expect(resultado).toBe(false);
    });
  });

  describe("operación 'obtenerEstadisticas'", () => {
    it("should return statistics for non-empty catalog", () => {
      const resultado = gestionarMetadatos(catalogo, "obtenerEstadisticas") as EstadisticasCatalogo;
      expect(resultado).toEqual({
        total: 4,
        activos: 3,
        deprecados: 1,
        porTipo: { llm: 3, embedding: 1 },
        ramMinima: 2,
        ramMaxima: 32,
      });
    });

    it("should return zeroed statistics for empty catalog", () => {
      const resultado = gestionarMetadatos([], "obtenerEstadisticas") as EstadisticasCatalogo;
      expect(resultado).toEqual({
        total: 0,
        activos: 0,
        deprecados: 0,
        porTipo: {},
        ramMinima: 0,
        ramMaxima: 0,
      });
    });

    it("should handle null/undefined values in models", () => {
      const catalogoConNulos: ModeloMetadato[] = [
        {
          id: "model-1",
          nombre: "Test",
          tipo: "llm",
          ramMinGB: 4,
          ramMaxGB: 8,
          version: "1.0.0",
          estado: "activo",
        },
        {
          id: "model-2",
          nombre: "Test 2",
          tipo: "llm",
          ramMinGB: 0,
          ramMaxGB: 0,
          version: "1.0.0",
          estado: "activo",
        },
      ];
      const resultado = gestionarMetadatos(catalogoConNulos, "obtenerEstadisticas") as EstadisticasCatalogo;
      expect(resultado.total).toBe(2);
      expect(resultado.ramMinima).toBe(0);
      expect(resultado.ramMaxima).toBe(8);
    });
  });

  describe("operación desconocida", () => {
    it("should throw for unknown operation", () => {
      expect(() => gestionarMetadatos(catalogo, "operacionDesconocida" as never)).toThrow(
        "Operación no soportada: operacionDesconocida"
      );
    });
  });
});

describe("filtrarPorRam", () => {
  const catalogo: ModeloMetadato[] = [
    {
      id: "model-1",
      nombre: "Modelo Pequeño",
      tipo: "llm",
      ramMinGB: 2,
      ramMaxGB: 4,
      version: "1.0.0",
      estado: "activo",
    },
    {
      id: "model-2",
      nombre: "Modelo Mediano",
      tipo: "llm",
      ramMinGB: 4,
      ramMaxGB: 8,
      version: "2.0.0",
      estado: "activo",
    },
    {
      id: "model-3",
      nombre: "Modelo Grande",
      tipo: "embedding",
      ramMinGB: 8,
      ramMaxGB: 16,
      version: "1.5.0",
      estado: "deprecado",
    },
  ];

  it("should return models where ramMinGB <= ramDisponibleGB", () => {
    const resultado = filtrarPorRam(catalogo, 8);
    expect(resultado).toHaveLength(3);
    expect(resultado.map((m) => m.id)).toEqual(["model-1", "model-2", "model-3"]);
  });

  it("should return all models when RAM is very high", () => {
    const resultado = filtrarPorRam(catalogo, 32);
    expect(resultado).toHaveLength(3);
  });

  it("should return empty array when no models fit", () => {
    const resultado = filtrarPorRam(catalogo, 1);
    expect(resultado).toHaveLength(0);
  });

  it("should return empty array for empty catalog", () => {
    const resultado = filtrarPorRam([], 8);
    expect(resultado).toHaveLength(0);
  });

  it("should not mutate original catalog", () => {
    const original = [...catalogo];
    filtrarPorRam(catalogo, 8);
    expect(catalogo).toEqual(original);
  });

  it("should handle null/undefined RAM", () => {
    const resultado = filtrarPorRam(catalogo, null as unknown as number);
    expect(resultado).toHaveLength(0);
  });
});

describe("verificarCompatibilidad", () => {
  const modelo: ModeloMetadato = {
    id: "model-1",
    nombre: "Test Model",
    tipo: "llm",
    ramMinGB: 4,
    ramMaxGB: 8,
    version: "1.0.0",
    estado: "activo",
  };

  it("should return true when ramDisponible >= ramMaxGB", () => {
    expect(verificarCompatibilidad(modelo, 8)).toBe(true);
    expect(verificarCompatibilidad(modelo, 16)).toBe(true);
  });

  it("should return false when ramDisponible < ramMaxGB", () => {
    expect(verificarCompatibilidad(modelo, 4)).toBe(false);
    expect(verificarCompatibilidad(modelo, 0)).toBe(false);
  });

  it("should return false for null/undefined RAM", () => {
    expect(verificarCompatibilidad(modelo, null as unknown as number)).toBe(false);
    expect(verificarCompatibilidad(modelo, undefined as unknown as number)).toBe(false);
  });

  it("should handle model with zero RAM requirements", () => {
    const modeloCero: ModeloMetadato = {
      ...modelo,
      ramMinGB: 0,
      ramMaxGB: 0,
    };
    expect(verificarCompatibilidad(modeloCero, 0)).toBe(true);
    expect(verificarCompatibilidad(modeloCero, 4)).toBe(true);
  });
});