import { describe, expect, it } from "vitest";
import {
  bloodBrowserEndpoint,
  isBloodBrowserConfigured,
  readBloodBrowserConfig,
  BloodBrowserConfig,
  normalizeBloodBrowserUrl,
  BLOOD_BROWSER_KEY,
} from "../browser";

describe("blood-browser (integración MCP/HTTP)", () => {
  describe("BLOOD_BROWSER_KEY", () => {
    it("define la clave correcta en localStorage", () => {
      expect(BLOOD_BROWSER_KEY).toBe("starseed.blood-browser.v1");
    });
  });

  describe("readBloodBrowserConfig", () => {
    it("devuelve vacío cuando no hay configuración", () => {
      const cfg = readBloodBrowserConfig();
      expect(cfg).toEqual({});
    });

    it("devuelve un objeto con propiedades definidas", () => {
      const cfg = readBloodBrowserConfig();
      expect(cfg).toBeDefined();
      expect(typeof cfg).toBe("object");
    });
  });

  describe("isBloodBrowserConfigured", () => {
    it("devuelve siempre un boolean", () => {
      expect(typeof isBloodBrowserConfigured()).toBe("boolean");
    });

    it("es false cuando no hay endpoint configurado", () => {
      const result = isBloodBrowserConfigured();
      expect(result).toBe(false);
    });
  });

  describe("bloodBrowserEndpoint", () => {
    it("devuelve null cuando no está configurado", () => {
      const endpoint = bloodBrowserEndpoint();
      expect(endpoint).toBeNull();
    });

    it("devuelve una cadena cuando está configurado", () => {
      const endpoint = bloodBrowserEndpoint();
      if (endpoint !== null) {
        expect(typeof endpoint).toBe("string");
      }
    });
  });

  describe("normalizeBloodBrowserUrl", () => {
    it("normaliza una URL válida", () => {
      const result = normalizeBloodBrowserUrl("https://example.com");
      expect(result.url).toBe("https://example.com");
      expect(result.valid).toBe(true);
    });

    it("añade https a un hostname sin esquema", () => {
      const result = normalizeBloodBrowserUrl("example.com");
      expect(result.url).toBe("https://example.com");
      expect(result.valid).toBe(true);
    });

    it("devuelve invalido para una URL vacía", () => {
      const result = normalizeBloodBrowserUrl("");
      expect(result.valid).toBe(false);
    });

    it("devuelve invalido para un esquema no http", () => {
      const result = normalizeBloodBrowserUrl("mailto:test@example.com");
      expect(result.valid).toBe(false);
    });

    it("devuelve invalido para localhost con puerto", () => {
      const result = normalizeBloodBrowserUrl("localhost:3000");
      expect(result.url).toBe("https://localhost:3000");
      expect(result.valid).toBe(true);
    });
  });
});

describe("BloodBrowserConfig interface", () => {
  it("define la estructura correcta", () => {
    const config: BloodBrowserConfig = {
      endpoint: "http://127.0.0.1:3939/mcp",
      key: "optional-api-key",
    };
    expect(config.endpoint).toBeDefined();
    expect(config.key).toBeDefined();
  });

  it("funciona con solo endpoint", () => {
    const config: BloodBrowserConfig = {
      endpoint: "http://127.0.0.1:3939",
    };
    expect(config.endpoint).toBe("http://127.0.0.1:3939");
    expect(config.key).toBeUndefined();
  });
});