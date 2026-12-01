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
import {
  agruparManifiesto,
  extensionDe,
  formatoDe,
  urlVisorBiblioteca,
  urlManifiesto,
  type ArchivoManifiesto,
} from "./manifiesto-cuenta";
import { esExcluido, manifiestoAccesible } from "./conectores-fuentes";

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
});

describe("manifiesto de cuenta · agruparManifiesto", () => {
  it("agrupa archivos por proyecto → canal → tipo", () => {
    const archivos: ArchivoManifiesto[] = [
      { ruta: "metagenesis/orquestacion/plan.md", tipo: "md", medio: "local" },
      { ruta: "metagenesis/orquestacion/estado.json", tipo: "json", medio: "nube" },
      { ruta: "metagenesis/telegram/avisos.md", tipo: "md", medio: "local" },
      { ruta: "starseed-os/genesis/leeme.md", tipo: "md", medio: "local" },
    ];
    const grupos = agruparManifiesto(archivos);
    expect(grupos.length).toBe(2);
    const meta = grupos.find((p) => p.proyecto === "metagenesis");
    expect(meta).toBeDefined();
    const orquestacion = meta!.canales.find((c) => c.canal === "orquestacion");
    expect(orquestacion).toBeDefined();
    const md = orquestacion!.tipos.find((t) => t.tipo === "md");
    expect(md?.archivos.length).toBe(1);
    const json = orquestacion!.tipos.find((t) => t.tipo === "json");
    expect(json?.archivos[0].medio).toBe("nube");
  });

  it("deriva el tipo de la extensión cuando no viene y usa canal raíz sin subcarpeta", () => {
    const archivos: ArchivoManifiesto[] = [{ ruta: "raiz.txt" }];
    const grupos = agruparManifiesto(archivos);
    expect(grupos[0].proyecto).toBe("raiz.txt");
    expect(grupos[0].canales[0].canal).toBe("raíz");
    expect(grupos[0].canales[0].tipos[0].tipo).toBe("txt");
  });

  it("omite entradas vacías y las rutas excluidas que le pasen", () => {
    const archivos: ArchivoManifiesto[] = [
      { ruta: "" },
      { ruta: "proyecto/canal/nota.md" },
      { ruta: "proyecto/canal/.env", tipo: "env" },
    ];
    const grupos = agruparManifiesto(archivos, ["proyecto/canal/.env"]);
    expect(grupos.length).toBe(1);
    expect(grupos[0].canales[0].tipos[0].archivos.length).toBe(1);
  });
});

describe("manifiesto de cuenta · visor universal", () => {
  it("deriva el formato de la ruta", () => {
    expect(formatoDe("archivo.txt")).toBe("texto");
    expect(formatoDe("imagen.png")).toBe("imagen");
    expect(formatoDe("video.mp4")).toBe("video");
    expect(formatoDe("datos.csv")).toBe("datos");
    expect(formatoDe("archivo.unknown")).toBe("texto");
  });

  it("genera la URL del visor universal", () => {
    expect(urlVisorBiblioteca("archivo.txt")).toBe(
      "/biblioteca/visor?ruta=archivo.txt",
    );
  });

  it("excluye secretos y solo muestra lo accesible", () => {
    const archivoPrivado: ArchivoManifiesto = {
      ruta: "proyecto/canal/privado.md",
      privado: true,
    };
    const archivoPublico: ArchivoManifiesto = {
      ruta: "proyecto/canal/publico.md",
      privado: false,
    };
    expect(manifiestoAccesible(archivoPrivado, "cuenta")).toBe(true);
    expect(manifiestoAccesible(archivoPrivado, "otro")).toBe(false);
    expect(manifiestoAccesible(archivoPublico, "otro")).toBe(true);
    expect(manifiestoAccesible({ ruta: "proyecto/canal/.env" }, "cuenta")).toBe(false);
  });
});