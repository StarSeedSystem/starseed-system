// @vitest-environment jsdom
// Prueba de la integración de blood-browser (context-dot-dev) en el acceso web
// de Astraura: catálogo, dirección del servidor, lectura real por HTTP y guía.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  BLOOD_BROWSER_LOCAL,
  direccionBloodBrowser,
  findWebAccessProvider,
  guiaBloodBrowser,
  leerConBloodBrowser,
  mensajeDeErrorBlood,
  readWebAccessConfig,
  saveWebAccessConfig,
  selectWebAccessProvider,
} from "@/ai/astraura/web-access";

const red = vi.fn<typeof fetch>();

beforeEach(() => {
  localStorage.clear();
  red.mockReset();
  vi.stubGlobal("fetch", red);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("catálogo", () => {
  it("declara blood-browser como proveedor local y gratuito", () => {
    const p = findWebAccessProvider("blood-browser");
    expect(p).toBeDefined();
    expect(p?.kind).toBe("local");
    expect(p?.free).toBe(true);
    expect(p?.repo).toBe("https://github.com/context-dot-dev/blood-browser");
  });

  it("lo elige para tareas de captura y pdf cuando está configurado", () => {
    expect(selectWebAccessProvider("captura en pdf")).toBeNull();
    saveWebAccessConfig("blood-browser", { endpoint: "https://casa.example" });
    const elegido = selectWebAccessProvider("captura en pdf");
    expect(elegido?.id).toBe("blood-browser");
  });
});

describe("direccionBloodBrowser", () => {
  it("recorta y quita la barra final", () => {
    expect(direccionBloodBrowser(" http://10.0.0.2:9222/ ")).toBe("http://10.0.0.2:9222");
  });

  it("rechaza lo que no es una dirección web", () => {
    expect(direccionBloodBrowser("casa")).toBeNull();
    expect(direccionBloodBrowser("ftp://casa")).toBeNull();
    expect(direccionBloodBrowser("")).toBeNull();
  });
});

describe("leerConBloodBrowser", () => {
  it("sin nada guardado usa el servidor de este aparato y manda la url", async () => {
    red.mockImplementation(async () => new Response("# Hola", { status: 200 }));
    expect(await leerConBloodBrowser("https://ejemplo.org")).toEqual({
      ok: true,
      texto: "# Hola",
      servidor: BLOOD_BROWSER_LOCAL,
    });
    expect(red).toHaveBeenCalledTimes(1);
    expect(red.mock.calls[0][0]).toBe(`${BLOOD_BROWSER_LOCAL}/v1/markdown`);
    const cuerpo = JSON.parse(String(red.mock.calls[0][1]?.body));
    expect(cuerpo).toEqual({ url: "https://ejemplo.org", prefer_markdown: true });
  });

  it("prueba el servidor guardado y luego el local, con la clave solo en el suyo", async () => {
    saveWebAccessConfig("blood-browser", { endpoint: "https://casa.example", key: "clave-de-prueba" });
    red.mockRejectedValueOnce(new TypeError("red")).mockResolvedValueOnce(new Response("# Hola", { status: 200 }));
    expect((await leerConBloodBrowser("https://ejemplo.org")).ok).toBe(true);
    expect(red.mock.calls.map((c) => c[0])).toEqual(["https://casa.example/v1/markdown", `${BLOOD_BROWSER_LOCAL}/v1/markdown`]);
    expect(red.mock.calls[0][1]?.headers).toHaveProperty("Authorization", "Bearer clave-de-prueba");
    expect(red.mock.calls[1][1]?.headers).not.toHaveProperty("Authorization");
  });

  it("distingue la falta de clave de la falta de servidor", async () => {
    red.mockImplementation(async () => new Response("{}", { status: 401 }));
    expect(await leerConBloodBrowser("https://ejemplo.org")).toMatchObject({ motivo: "clave" });
    red.mockRejectedValue(new TypeError("red"));
    expect(await leerConBloodBrowser("https://ejemplo.org")).toMatchObject({ motivo: "sin-servidor" });
  });

  it("cuenta el error del servidor como fallo de página con su mensaje", async () => {
    red.mockImplementation(
      async () => new Response(JSON.stringify({ code: "bad_url", message: "no se pudo abrir", request_id: "r1" }), { status: 400 }),
    );
    expect(await leerConBloodBrowser("https://ejemplo.org")).toEqual({
      ok: false,
      motivo: "pagina",
      error: "no se pudo abrir",
    });
  });

  it("no manda a Blood Browser direcciones que no son web", async () => {
    expect(await leerConBloodBrowser("file:///etc/passwd")).toMatchObject({ ok: false, motivo: "pagina" });
    expect(red).not.toHaveBeenCalled();
  });

  it("una respuesta vacía no se hace pasar por lectura", async () => {
    red.mockImplementation(async () => new Response("  \n ", { status: 200 }));
    expect(await leerConBloodBrowser("https://ejemplo.org")).toMatchObject({ ok: false, motivo: "pagina" });
  });
});

describe("mensajeDeErrorBlood y guía", () => {
  it("saca el mensaje del cuerpo JSON o cae a una frase honesta", () => {
    expect(mensajeDeErrorBlood(JSON.stringify({ message: "se cayó" }))).toBe("se cayó");
    expect(mensajeDeErrorBlood("texto plano")).toBe("Blood Browser no pudo abrir esta página.");
    expect(mensajeDeErrorBlood("")).toBe("Blood Browser no pudo abrir esta página.");
  });

  it("da la orden de servir en cada ordenador y ninguna en el teléfono", () => {
    for (const os of ["macos", "linux", "windows"]) {
      expect(guiaBloodBrowser(os)).toContain("@context-dot-dev/blood-browser");
      expect(guiaBloodBrowser(os)).toContain("serve");
    }
    for (const os of ["android", "ios", "unknown"]) expect(guiaBloodBrowser(os)).toBeNull();
  });
});

describe("config guardada", () => {
  it("viaja por el almacén unificado de acceso web", () => {
    saveWebAccessConfig("blood-browser", { endpoint: "http://127.0.0.1:9222", key: "k" });
    expect(readWebAccessConfig()["blood-browser"]).toEqual({ endpoint: "http://127.0.0.1:9222", key: "k" });
  });
});
