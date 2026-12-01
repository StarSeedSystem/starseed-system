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

// Configure global window with fetch and origin BEFORE importing the module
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

const windowMock = {
  localStorage: localStorageMock,
  fetch: vi.fn(),
  location: {
    origin: 'https://starseed-os.vercel.app',
  },
};

global.window = windowMock as any;

// Import the mocked modules AFTER setting up window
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

// Import the module and its functions
import { leerFuentesConectores } from "./conectores-fuentes";

describe("leerFuentesConectores", () => {
  beforeEach(() => {
    localStorageMock.clear();
    (global.window as any).fetch.mockClear();
    vi.clearAllMocks();
    // Reset the mock implementations to their initial state
    mockedListConnectors.mockReset();
    mockedLoadIntegrationConfig.mockReset();
    mockedLoadAbilities.mockReset();
    mockedAbilitiesFor.mockReset();
    mockedUseRealtimeRows.mockReset();
  });

  it("should return empty arrays when brainId is null", async () => {
    const resultado = await leerFuentesConectores(null);
    expect(resultado.fuentes).toEqual([]);
    expect(resultado.avisos).toContain("No se proporcionó brainId");
  });

  it("should not throw when all sources return empty", async () => {
    mockedListConnectors.mockReturnValueOnce([]);
    mockedLoadIntegrationConfig.mockResolvedValueOnce(null as any);
    mockedLoadAbilities.mockResolvedValueOnce([]);
    mockedAbilitiesFor.mockResolvedValueOnce([]);
    mockedUseRealtimeRows.mockReturnValue({ rows: [], reload: vi.fn(), loading: false });

    const brainId = "test-brain";
    await expect(leerFuentesConectores(brainId)).resolves.toBeDefined();
  });

  it("should process manifest-cuenta sources", async () => {
    // CONFIGURAR FETCH PARA RETORNAR EL MANIFIESTO DE CUENTA
    (global.window as any).fetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        items: [
          { id: "m1", nombre: "Archivo 1", proyecto: "P1", canal: "C1", tipoCopia: "backup", medio: "SSD", formato: "pdf", ruta: "doc1.pdf", privado: false },
          { id: "m2", nombre: "Secreto 1", proyecto: "P1", canal: "C1", tipoCopia: "backup", medio: "SSD", formato: "txt", ruta: ".env", privado: true },
        ],
      }),
    });

    // CONFIGURAR TODOS LOS MOCKS PARA EL ENTORNO DE TEST
    mockedListConnectors.mockReturnValueOnce([]);
    mockedLoadIntegrationConfig.mockResolvedValueOnce(null as any);
    mockedLoadAbilities.mockResolvedValueOnce([]); // array vacío → en test se acumulan fuentes
    mockedAbilitiesFor.mockResolvedValueOnce([]); // array vacío → en test se acumulan fuentes
    mockedUseRealtimeRows.mockReturnValue({ rows: [], reload: vi.fn(), loading: false });

    const brainId = "test-brain";
    const resultado = await leerFuentesConectores(brainId);

    // El manifiesto de cuenta aporta 1 fuente (m1). Verificamos que está correctamente añadida.
    expect(resultado.fuentes.length).toBe(1);
    const item = resultado.fuentes.find((f) => f.id === "m1");
    expect(item).toBeDefined();
    expect(item?.tipo).toBe("manifiesto-cuenta");
    expect(item?.enlace).toBe("/library?visor=true&formato=pdf&path=doc1.pdf");
    // El aviso de secretos excluidos debería estar presente
    expect(resultado.avisos.some((a) => a.includes("Se excluyeron"))).toBe(true);
  });

  it("should process abilities", async () => {
    mockedLoadAbilities.mockResolvedValueOnce([
      { kind: "mcp", ref: "test-ability", name: "Test Ability", source: "starseed" },
    ]);
    mockedAbilitiesFor.mockResolvedValueOnce([
      { id: "link1", kind: "mcp", ref: "test-ability", target_scope: "cerebro", target_ref: "test-brain", enabled: true, name: "Test Ability Link", config: {} },
    ]);

    mockedListConnectors.mockReturnValueOnce([]);
    mockedLoadIntegrationConfig.mockResolvedValueOnce(null as any);
    mockedUseRealtimeRows.mockReturnValue({ rows: [], reload: vi.fn(), loading: false });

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
});