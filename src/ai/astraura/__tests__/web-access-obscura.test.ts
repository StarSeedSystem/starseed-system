import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  WEB_ACCESS_PROVIDERS,
  selectWebAccessProvider,
  isProviderAvailable,
  findWebAccessProvider,
  type WebAccessProvider,
  type WebAccessConfig,
} from "@/ai/astraura/web-access";

const OBSCURA_ID = "obscura";

function mockLocalStorage(config: WebAccessConfig) {
  const store = new Map<string, string>();
  store.set("starseed.astraura.webaccess.v1", JSON.stringify(config));
  vi.stubGlobal("window", {
    localStorage: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => store.set(key, value),
      removeItem: (key: string) => store.delete(key),
      clear: () => store.clear(),
    },
  });
}

describe("WEB_ACCESS_PROVIDERS incluye obscura", () => {
  it("declara obscura como proveedor local/OSS", () => {
    const obscura = WEB_ACCESS_PROVIDERS.find((p) => p.id === OBSCURA_ID);
    expect(obscura).toBeDefined();
    expect(obscura?.kind).toBe("local");
    expect(obscura?.free).toBe(true);
    expect(obscura?.repo).toBe("https://github.com/h4ckf0r0day/obscura");
  });

  it("no lleva claves en el catálogo", () => {
    const obscura = WEB_ACCESS_PROVIDERS.find((p) => p.id === OBSCURA_ID);
    const texto = JSON.stringify(obscura);
    expect(texto).not.toContain("sk-");
    expect(texto).not.toContain("Bearer");
  });

  it("tiene capacidades relevantes para navegación headless", () => {
    const obscura = WEB_ACCESS_PROVIDERS.find((p) => p.id === OBSCURA_ID);
    expect(obscura?.strengths).toContain("headless");
    expect(obscura?.strengths).toContain("cdp");
    expect(obscura?.strengths).toContain("javascript");
    expect(obscura?.strengths).toContain("stealth");
  });
});

describe("isProviderAvailable con obscura", () => {
  const obscura: WebAccessProvider = WEB_ACCESS_PROVIDERS.find((p) => p.id === OBSCURA_ID)!;

  it("requiere endpoint configurado (es local/OSS)", () => {
    const cfgVacio: WebAccessConfig = {};
    expect(isProviderAvailable(obscura, cfgVacio)).toBe(false);

    const cfgConEndpoint: WebAccessConfig = { [OBSCURA_ID]: { endpoint: "http://localhost:9222" } };
    expect(isProviderAvailable(obscura, cfgConEndpoint)).toBe(true);

    const cfgSoloKey: WebAccessConfig = { [OBSCURA_ID]: { key: "algo" } };
    expect(isProviderAvailable(obscura, cfgSoloKey)).toBe(false);
  });
});

describe("selectWebAccessProvider con obscura", () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
  });

  it("elige obscura cuando está disponible y la tarea pide headless/stealth", () => {
    mockLocalStorage({
      [OBSCURA_ID]: { endpoint: "http://localhost:9222" },
      crawl4ai: { endpoint: "http://localhost:11235" },
    });
    const elegido = selectWebAccessProvider("navegación headless stealth javascript");
    expect(elegido?.id).toBe(OBSCURA_ID);
  });

  it("no elige obscura si no tiene endpoint aunque otras sí", () => {
    mockLocalStorage({
      crawl4ai: { endpoint: "http://localhost:11235" },
    });
    const elegido = selectWebAccessProvider("headless stealth");
    expect(elegido?.id).not.toBe(OBSCURA_ID);
  });
});

describe("findWebAccessProvider", () => {
  it("resuelve obscura por id", () => {
    const p = findWebAccessProvider(OBSCURA_ID);
    expect(p?.id).toBe(OBSCURA_ID);
  });
});
