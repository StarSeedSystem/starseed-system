/**
 * Tests del módulo puro de fuentes de Edificios (EDI1205B).
 * Módulo PURO: sin `node:*`, sin red, sin React.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  CATALOGO_FUENTES,
  obtenerFuente,
  fuentesPorMedio,
  fuentesParaPiso,
  formatearMetadatos,
  type DefinicionFuente,
  type MetadatosFuente,
  type RespuestaFuente,
  type FuenteId,
  type MedioFuente,
} from "../fuentes";

const AHORA = 1_750_000_000_000;

describe("fuentes — catálogo y consultas", () => {
  it("define todas las fuentes del catálogo con IDs únicos", () => {
    const ids = Object.keys(CATALOGO_FUENTES);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.length).toBeGreaterThan(0);
  });

  it("cada fuente tiene id, nombre, descripción, medio, formato y fetcher", () => {
    for (const [id, fuente] of Object.entries(CATALOGO_FUENTES)) {
      expect(fuente.id).toBe(id);
      expect(typeof fuente.nombre).toBe("string");
      expect(fuente.nombre.length).toBeGreaterThan(0);
      expect(typeof fuente.descripcion).toBe("string");
      expect(["mando", "neuronas", "cerebros", "local", "organos", "telepatia", "recursos", "servidores"]).toContain(fuente.medio);
      expect(["lista", "tabla", "grilla", "galeria", "detalle", "calendario"]).toContain(fuente.formatoPorDefecto);
      expect(typeof fuente.fetcher).toBe("function");
    }
  });

  it("obtenerFuente devuelve la fuente correcta por ID", () => {
    const fuente = obtenerFuente("mando-canales");
    expect(fuente).toBeDefined();
    expect(fuente?.id).toBe("mando-canales");
    expect(fuente?.medio).toBe("mando");
  });

  it("obtenerFuente devuelve undefined para ID inexistente", () => {
    expect(obtenerFuente("no-existe" as FuenteId)).toBeUndefined();
  });

  it("fuentesPorMedio filtra correctamente por medio", () => {
    const mando = fuentesPorMedio("mando");
    expect(mando.length).toBeGreaterThan(0);
    for (const f of mando) {
      expect(f.medio).toBe("mando");
    }

    const neuronas = fuentesPorMedio("neuronas");
    expect(neuronas.length).toBeGreaterThan(0);
    for (const f of neuronas) {
      expect(f.medio).toBe("neuronas");
    }

    const inexistente = fuentesPorMedio("no-existe" as MedioFuente);
    expect(inexistente).toHaveLength(0);
  });

  it("fuentesParaPiso devuelve fuentes según la función del piso", () => {
    const operaciones = fuentesParaPiso("operaciones");
    expect(operaciones.length).toBeGreaterThan(0);
    expect(operaciones.some((f) => f.id === "mando-canales")).toBe(true);
    expect(operaciones.some((f) => f.id === "mando-directores")).toBe(true);
    expect(operaciones.some((f) => f.id === "mando-colas")).toBe(true);

    const desarrollo = fuentesParaPiso("desarrollo");
    expect(desarrollo.some((f) => f.id === "mando-agentes")).toBe(true);
    expect(desarrollo.some((f) => f.id === "mando-medios")).toBe(true);

    const libre = fuentesParaPiso("libre");
    expect(libre).toHaveLength(0);

    const desconocida = fuentesParaPiso("no-existe");
    expect(desconocida).toHaveLength(0);
  });
});

describe("fuentes — formatearMetadatos", () => {
  it("formatea metadatos completos", () => {
    const meta: MetadatosFuente = {
      medio: "mando",
      obtenidoEn: AHORA,
      error: null,
      vacio: false,
    };
    const resultado = formatearMetadatos(meta);
    expect(resultado).toContain("medio: mando");
    expect(resultado).toContain("obtenido:");
    expect(resultado).not.toContain("error:");
    expect(resultado).not.toContain("sin datos");
  });

  it("incluye error cuando hay error", () => {
    const meta: MetadatosFuente = {
      medio: "mando",
      obtenidoEn: AHORA,
      error: "HTTP 500",
      vacio: true,
    };
    const resultado = formatearMetadatos(meta);
    expect(resultado).toContain("error: HTTP 500");
    expect(resultado).toContain("sin datos");
  });

  it("indica sin datos cuando vacio es true", () => {
    const meta: MetadatosFuente = {
      medio: "local",
      obtenidoEn: null,
      error: null,
      vacio: true,
    };
    const resultado = formatearMetadatos(meta);
    expect(resultado).toContain("sin datos");
    expect(resultado).not.toContain("obtenido:");
  });

  it("maneja obtenidoEn null", () => {
    const meta: MetadatosFuente = {
      medio: "cerebros",
      obtenidoEn: null,
      error: "Tiempo agotado",
      vacio: true,
    };
    const resultado = formatearMetadatos(meta);
    expect(resultado).toContain("medio: cerebros");
    expect(resultado).toContain("error: Tiempo agotado");
    expect(resultado).toContain("sin datos");
    expect(resultado).not.toContain("obtenido:");
  });
});

describe("fuentes — tipos de respuesta y fetcher (con fetcher inyectado)", () => {
  it("RespuestaFuente tiene datos y metadatos", () => {
    const respuesta: RespuestaFuente<string[]> = {
      datos: ["a", "b"],
      metadatos: { medio: "mando", obtenidoEn: AHORA, error: null, vacio: false },
    };
    expect(respuesta.datos).toEqual(["a", "b"]);
    expect(respuesta.metadatos.vacio).toBe(false);
  });

  it("fetcher inyectado permite probar sin red real", async () => {
    const fetcherInyectado = vi.fn<(opts?: { señal?: AbortSignal; timeoutMs?: number }) => Promise<RespuestaFuente<number[]>>>().mockResolvedValue({
      datos: [1, 2, 3],
      metadatos: { medio: "local", obtenidoEn: AHORA, error: null, vacio: false },
    });

    const fuenteTest: DefinicionFuente<number[]> = {
      id: "test-fuente",
      nombre: "Fuente de prueba",
      descripcion: "Para tests",
      medio: "local",
      formatoPorDefecto: "lista",
      fetcher: fetcherInyectado,
    };

    const resultado = await fuenteTest.fetcher();
    expect(fetcherInyectado).toHaveBeenCalledTimes(1);
    expect(resultado.datos).toEqual([1, 2, 3]);
    expect(resultado.metadatos.medio).toBe("local");
  });

  it("fetcher inyectado puede simular error", async () => {
    const fetcherError = vi.fn<(opts?: { señal?: AbortSignal; timeoutMs?: number }) => Promise<RespuestaFuente<null>>>().mockResolvedValue({
      datos: null,
      metadatos: { medio: "mando", obtenidoEn: AHORA, error: "HTTP 404", vacio: true },
    });

    const fuenteTest: DefinicionFuente<null> = {
      id: "test-error",
      nombre: "Fuente con error",
      descripcion: "Simula error",
      medio: "mando",
      formatoPorDefecto: "lista",
      fetcher: fetcherError,
    };

    const resultado = await fuenteTest.fetcher();
    expect(resultado.datos).toBeNull();
    expect(resultado.metadatos.error).toBe("HTTP 404");
    expect(resultado.metadatos.vacio).toBe(true);
  });

  it("fetcher inyectado puede simular datos vacíos sin error", async () => {
    const fetcherVacio = vi.fn<(opts?: { señal?: AbortSignal; timeoutMs?: number }) => Promise<RespuestaFuente<string[]>>>().mockResolvedValue({
      datos: [],
      metadatos: { medio: "local", obtenidoEn: AHORA, error: null, vacio: true },
    });

    const fuenteTest: DefinicionFuente<string[]> = {
      id: "test-vacio",
      nombre: "Fuente vacía",
      descripcion: "Sin datos",
      medio: "local",
      formatoPorDefecto: "lista",
      fetcher: fetcherVacio,
    };

    const resultado = await fuenteTest.fetcher();
    expect(resultado.datos).toEqual([]);
    expect(resultado.metadatos.error).toBeNull();
    expect(resultado.metadatos.vacio).toBe(true);
  });
});