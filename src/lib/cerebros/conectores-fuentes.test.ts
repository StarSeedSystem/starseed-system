import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock the modules
vi.mock('../connectors/store', () => ({
  listConnectors: vi.fn(),
}));
vi.mock('../integrations', () => ({
  INTEGRATIONS: [] as any,
  loadIntegrationConfig: vi.fn(),
}));
vi.mock('../abilities/abilities', () => ({
  loadAbilities: vi.fn(),
  abilitiesFor: vi.fn(),
}));
vi.mock('../realtime/realtime', () => ({
  useRealtimeRows: vi.fn(),
}));

// Import the mocked modules
import { listConnectors } from '../connectors/store';
import { INTEGRATIONS, loadIntegrationConfig } from '../integrations';
import { loadAbilities, abilitiesFor } from '../abilities/abilities';
import { useRealtimeRows } from '../realtime/realtime';

// Now we can mock the functions
const mockedListConnectors = vi.mocked(listConnectors);
const mockedLoadIntegrationConfig = vi.mocked(loadIntegrationConfig);
const mockedLoadAbilities = vi.mocked(loadAbilities);
const mockedAbilitiesFor = vi.mocked(abilitiesFor);
const mockedUseRealtimeRows = vi.mocked(useRealtimeRows);

import { leerFuentesConectores } from "./conectores-fuentes";

// Mock de localStorage
const localStorageMock = (() => {
  let store: Record<string, string> = {};
  return {
    getItem: (key: string): string | null => store[key] ?? null,
    setItem: (key: string, value: string): void => {
      store[key] = value.toString();
    },
    clear: (): void => {
      store = {};
    },
  };
})();

// Mock de fetch
const fetchMock = vi.fn();

// Create a mock window object
const windowMock = {
  localStorage: localStorageMock,
  fetch: fetchMock,
};

// Set the mock window as the global window
global.window = windowMock as any;
// Also mock global fetch
global.fetch = fetchMock;

describe("leerFuentesConectores", () => {
  beforeEach(() => {
    localStorageMock.clear();
    fetchMock.mockClear();
    vi.clearAllMocks();
    // Reset the mock implementations to their initial state
    mockedListConnectors.mockReset();
    mockedLoadIntegrationConfig.mockReset();
    mockedLoadAbilities.mockReset();
    mockedUseRealtimeRows.mockReset();
  });

  it("should return empty arrays when brainId is null", async () => {
    const resultado = await leerFuentesConectores(null);
    expect(resultado.fuentes).toEqual([]);
    expect(resultado.avisos).toContain("No se proporcionó brainId");
  });

  it("should not throw when all sources return empty", async () => {
    // Mock all sources to return empty
    mockedListConnectors.mockReturnValueOnce([]);
    mockedLoadIntegrationConfig.mockResolvedValueOnce(null as any);
    mockedLoadAbilities.mockResolvedValueOnce([]);
    mockedUseRealtimeRows.mockReturnValue({ rows: [], reload: vi.fn(), loading: false });
    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => [],
    });

    const brainId = "test-brain";
    await expect(leerFuentesConectores(brainId)).resolves.toBeDefined();
  });

  it("should process abilities", async () => {
    // Mock loadAbilities to return an ability
    mockedLoadAbilities.mockResolvedValueOnce([
      { kind: "mcp", ref: "test-ability", name: "Test Ability", source: "starseed" },
    ]);
    // Mock abilitiesFor to return an array with one link (so the ability is linked)
    mockedAbilitiesFor.mockResolvedValueOnce([
      { id: "link1", kind: "mcp", ref: "test-ability", target_scope: "cerebro", target_ref: "test-brain", enabled: true, name: "Test Ability Link", config: {} },
    ]);

    // Mock other dependencies
    mockedListConnectors.mockReturnValueOnce([]);
    mockedLoadIntegrationConfig.mockResolvedValueOnce(null as any);
    mockedUseRealtimeRows.mockReturnValue({ rows: [], reload: vi.fn(), loading: false });
    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => [],
    });

    const brainId = "test-brain";
    const resultado = await leerFuentesConectores(brainId);

    expect(resultado.fuentes.length).toBeGreaterThan(0);
    const ability = resultado.fuentes.find((f) => f.id === "mcp:test-ability");
    expect(ability).toBeDefined();
    expect(ability?.tipo).toBe("mcp");
    expect(ability?.estado).toBe("conectado"); // because linked
    expect(ability?.enlace).toBe(`/habilidades/test-ability`);
    expect(ability?.enCerebro).toBe(true);
  });

  describe("fuente cerebro-cuenta (manifiesto-cuenta.json)", () => {
    const manifiestoCuentaMock = {
      proyectos: {
        "produccion-starseed": {
          nombre: "Producción StarSeed",
          privado: true,
          canales: {
            "00-ficha-y-plan": {
              nombre: "00 Ficha y plan",
              tipos: {
                documento: [
                  {
                    id: "doc-001",
                    nombre: "PRD1201.md",
                    formato: "markdown",
                    mime: "text/markdown",
                    copias: [
                      { medio: "drive", url: "https://drive.google.com/file/d/abc123", fecha: "2026-11-30T10:00:00Z" },
                      { medio: "maggabox", ruta: "/capas_privadas/maggasukha/produccion-starseed/00-ficha-y-plan/PRD1201.md", fecha: "2026-11-30T10:05:00Z" },
                      { medio: "memory-root", ruta: "starseed_memory_root/produccion/produccion-starseed/00/PRD1201.md", fecha: "2026-11-30T10:10:00Z" }
                    ]
                  }
                ],
                imagen: [
                  {
                    id: "img-001",
                    nombre: "storyboard-01.png",
                    formato: "png",
                    mime: "image/png",
                    copias: [
                      { medio: "drive", url: "https://drive.google.com/file/d/def456", fecha: "2026-11-30T11:00:00Z" },
                      { medio: "maggabox", ruta: "/capas_privadas/maggasukha/produccion-starseed/00-ficha-y-plan/storyboard-01.png", fecha: "2026-11-30T11:05:00Z" }
                    ]
                  }
                ]
              }
            },
            "01-investigacion": {
              nombre: "01 Investigación",
              tipos: {
                documento: [
                  {
                    id: "doc-002",
                    nombre: "investigacion-mercado.md",
                    formato: "markdown",
                    mime: "text/markdown",
                    copias: [
                      { medio: "drive", url: "https://drive.google.com/file/d/ghi789", fecha: "2026-11-29T10:00:00Z" }
                    ]
                  }
                ]
              }
            }
          }
        },
        "biblioteca-mensajes": {
          nombre: "Biblioteca de mensajes de difusión",
          privado: false,
          canales: {
            "02-variaciones": {
              nombre: "02 Variaciones",
              tipos: {
                video: [
                  {
                    id: "vid-001",
                    nombre: "promo-vertical.mp4",
                    formato: "mp4",
                    mime: "video/mp4",
                    copias: [
                      { medio: "drive", url: "https://drive.google.com/file/d/jkl012", fecha: "2026-11-28T10:00:00Z" },
                      { medio: "maggabox", ruta: "/capas_publicas/biblioteca-mensajes/02-variaciones/promo-vertical.mp4", fecha: "2026-11-28T10:05:00Z" }
                    ]
                  }
                ]
              }
            }
          }
        }
      }
    };

    beforeEach(() => {
      // Mock all other sources to return empty
      mockedListConnectors.mockReturnValue([]);
      mockedLoadIntegrationConfig.mockResolvedValue(null as any);
      mockedLoadAbilities.mockResolvedValue([]);
      mockedUseRealtimeRows.mockReturnValue({ rows: [], reload: vi.fn(), loading: false });
      // Mock fetch for /api/externos/vinculos
      fetchMock.mockImplementation((url: string) => {
        if (url === '/api/externos/vinculos') {
          return Promise.resolve({
            ok: true,
            json: async () => [],
          });
        }
        if (url.includes('/api/cerebro/manifiesto-cuenta') || url.includes('manifiesto-cuenta.json')) {
          return Promise.resolve({
            ok: true,
            json: async () => manifiestoCuentaMock,
          });
        }
        return Promise.resolve({
          ok: true,
          json: async () => [],
        });
      });
    });

    it("should fetch and process manifiesto-cuenta.json from MetaGenesis node/cloud", async () => {
      const brainId = "test-brain";
      const resultado = await leerFuentesConectores(brainId);

      // Should have fetched the manifiesto
      expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining('manifiesto-cuenta'));
      
      // Should have sources of type 'cerebro-cuenta'
      const fuentesCerebroCuenta = resultado.fuentes.filter(f => f.tipo === 'cerebro-cuenta');
      expect(fuentesCerebroCuenta.length).toBeGreaterThan(0);
    });

    it("should group by project → canal → tipo", async () => {
      const brainId = "test-brain";
      const resultado = await leerFuentesConectores(brainId);

      const fuentesCerebroCuenta = resultado.fuentes.filter(f => f.tipo === 'cerebro-cuenta');
      
      // Should have entries for each project
      const proyectos = new Set(fuentesCerebroCuenta.map(f => f.proyecto));
      expect(proyectos.has("produccion-starseed")).toBe(true);
      expect(proyectos.has("biblioteca-mensajes")).toBe(true);

      // Should have entries for each canal within a project
      const canalesProduccion = fuentesCerebroCuenta.filter(f => f.proyecto === "produccion-starseed");
      const canalesNombres = new Set(canalesProduccion.map(f => f.canal));
      expect(canalesNombres.has("00-ficha-y-plan")).toBe(true);
      expect(canalesNombres.has("01-investigacion")).toBe(true);
    });

    it("should include medio of each copy", async () => {
      const brainId = "test-brain";
      const resultado = await leerFuentesConectores(brainId);

      const fuentesCerebroCuenta = resultado.fuentes.filter(f => f.tipo === 'cerebro-cuenta');
      
      // Each source should have copia info with medio
      for (const fuente of fuentesCerebroCuenta) {
        expect(fuente.copias).toBeDefined();
        const copias = fuente.copias ?? [];
        expect(Array.isArray(copias)).toBe(true);
        for (const copia of copias) {
          expect(copia.medio).toBeDefined();
          expect(typeof copia.medio).toBe('string');
          expect(copia.medio.length).toBeGreaterThan(0);
        }
      }
    });

    it("should have links to Library universal viewer based on format", async () => {
      const brainId = "test-brain";
      const resultado = await leerFuentesConectores(brainId);

      const fuentesCerebroCuenta = resultado.fuentes.filter(f => f.tipo === 'cerebro-cuenta');
      
      for (const fuente of fuentesCerebroCuenta) {
        expect(fuente.enlace).toBeDefined();
        expect(typeof fuente.enlace).toBe('string');
        // Link should point to library viewer with the file info
        expect(fuente.enlace).toContain('/library');
      }
    });

    it("should respect private/public (private only for the account)", async () => {
      const brainId = "test-brain";
      const resultado = await leerFuentesConectores(brainId);

      const fuentesCerebroCuenta = resultado.fuentes.filter(f => f.tipo === 'cerebro-cuenta');
      
      // Private project should be marked as private
      const privadas = fuentesCerebroCuenta.filter(f => f.privado === true);
      expect(privadas.length).toBeGreaterThan(0);
      expect(privadas.every(f => f.proyecto === "produccion-starseed")).toBe(true);

      // Public project should be marked as public
      const publicas = fuentesCerebroCuenta.filter(f => f.privado === false);
      expect(publicas.length).toBeGreaterThan(0);
      expect(publicas.every(f => f.proyecto === "biblioteca-mensajes")).toBe(true);
    });
  });
});