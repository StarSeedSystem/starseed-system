// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import {
  OBSCURA_LOCAL, direccionObscura, guiaObscura, leerConObscura, saveWebAccessConfig, selectWebAccessProvider,
} from "@/ai/astraura/web-access";
import { RECURSO_OBSCURA, catalogoDeclarado, consultarViasNavegador } from "@/lib/agentes/taller";
import { WebFrame } from "@/components/browser/web-frame";

vi.mock("@/context/appearance-context", () => ({ useAppearance: () => ({ config: { themeStore: { activeMode: "secondary" } } }) }));

const texto = (id: number, text: string, isError = false) => ({ id, result: { content: [{ type: "text", text }], isError } });
const respuesta = (datos: unknown, status = 200) => new Response(JSON.stringify(datos), { status });
const BIEN = [texto(1, "Navigated"), texto(2, "# Hola")];
const red = vi.fn<typeof fetch>();

beforeEach(() => {
  localStorage.clear();
  red.mockReset();
  vi.stubGlobal("fetch", red);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("leerConObscura", () => {
  it("sin nada guardado usa el servidor de este aparato y abre y lee en una sola petición", async () => {
    red.mockImplementation(async () => respuesta(BIEN));
    expect(await leerConObscura("https://ejemplo.org")).toEqual({ ok: true, texto: "# Hola", servidor: OBSCURA_LOCAL });
    expect(red).toHaveBeenCalledTimes(1);
    const cuerpo = JSON.parse(String(red.mock.calls[0][1]?.body));
    expect(cuerpo.map((c: { params: { name: string } }) => c.params.name)).toEqual(["browser_navigate", "browser_markdown"]);
  });

  it("si el servidor guardado no contesta pasa al local, sin enseñarle la clave del otro", async () => {
    saveWebAccessConfig("obscura", { endpoint: "https://casa.example", key: "clave-de-prueba" });
    red.mockRejectedValueOnce(new TypeError("red")).mockResolvedValueOnce(respuesta(BIEN));
    expect((await leerConObscura("https://ejemplo.org")).ok).toBe(true);
    expect(red.mock.calls.map((c) => c[0])).toEqual(["https://casa.example/mcp", OBSCURA_LOCAL]);
    expect(red.mock.calls[0][1]?.headers).toHaveProperty("Authorization");
    expect(red.mock.calls[1][1]?.headers).not.toHaveProperty("Authorization");
  });

  it("si la página no abre lo dice y no entrega el texto de la página anterior", async () => {
    red.mockImplementation(async () => respuesta([texto(1, "Error: Network error", true), texto(2, "página anterior")]));
    expect(await leerConObscura("https://ejemplo.org")).toEqual({ ok: false, motivo: "pagina", error: "Error: Network error" });
  });

  it("distingue la falta de clave de la falta de servidor", async () => {
    red.mockImplementation(async () => respuesta({}, 401));
    expect(await leerConObscura("https://ejemplo.org")).toMatchObject({ motivo: "clave" });
    red.mockRejectedValue(new TypeError("red"));
    expect(await leerConObscura("https://ejemplo.org")).toMatchObject({ motivo: "sin-servidor" });
  });

  it("no manda a Obscura direcciones que no son web", async () => {
    expect(await leerConObscura("file:///etc/passwd")).toMatchObject({ ok: false, motivo: "pagina" });
    expect(red).not.toHaveBeenCalled();
  });
});

describe("guía, dirección y catálogo", () => {
  it("da la orden de cada ordenador y ninguna en el teléfono", () => {
    expect(guiaObscura("macos", "https://os.example")).toContain("-macos.tar.gz");
    expect(guiaObscura("linux", "https://os.example")).toContain('OBSCURA_MCP_ALLOWED_ORIGINS="https://os.example"');
    expect(guiaObscura("windows", "https://os.example")).toContain(".\\obscura.exe mcp --http");
    for (const os of ["android", "ios", "unknown"]) expect(guiaObscura(os, "https://os.example")).toBeNull();
  });

  it("completa la dirección y rechaza lo que no es web", () => {
    expect(direccionObscura(" http://10.0.0.2:3939 ")).toBe("http://10.0.0.2:3939/mcp");
    expect(direccionObscura("casa")).toBeNull();
    expect(direccionObscura("ftp://casa")).toBeNull();
  });

  it("solo cuenta como disponible cuando se configuró o se comprobó", () => {
    expect(selectWebAccessProvider("página con javascript")).toBeNull();
    saveWebAccessConfig("obscura", { endpoint: "https://casa.example" });
    expect(selectWebAccessProvider("página con javascript")?.id).toBe("obscura");
    expect(catalogoDeclarado()).toContain(RECURSO_OBSCURA);
    const vias = (c: string[]) => consultarViasNavegador({ maquina: "nube", comprobacionesSuperadas: c }).disponibles;
    expect(vias([])).toEqual([]);
    expect(vias(["OBSCURA_MCP_CONECTADO"])).toEqual([RECURSO_OBSCURA]);
  });
});

describe("el Navegador ante un sitio que no se deja incrustar", () => {
  const abrir = () => render(<WebFrame url="https://github.com" title="GitHub" />);

  it("no pide nada hasta que la persona pulsa, y entonces enseña el texto", async () => {
    red.mockImplementation(async () => respuesta(BIEN));
    abrir();
    const boton = await screen.findByRole("button", { name: "Leer aquí" });
    // El marco ya consulta el estado de la VPN por su cuenta: aquí solo importa Obscura.
    expect(red.mock.calls.filter((c) => c[0] === OBSCURA_LOCAL)).toEqual([]);
    fireEvent.click(boton);
    expect(await screen.findByText("# Hola")).toBeTruthy();
  });

  it("sin Obscura lo explica y guarda la dirección de otro aparato al reintentar", async () => {
    red.mockRejectedValue(new TypeError("red"));
    abrir();
    fireEvent.click(await screen.findByRole("button", { name: "Leer aquí" }));
    expect((await screen.findByRole("alert")).textContent).toContain("no está en marcha");
    fireEvent.change(screen.getByLabelText("Dirección de Obscura en otro aparato"), { target: { value: "https://casa.example" } });
    red.mockImplementation(async () => respuesta(BIEN));
    fireEvent.click(screen.getAllByRole("button", { name: "Reintentar" }).at(-1)!);
    expect(await screen.findByText("# Hola")).toBeTruthy();
    expect(red.mock.calls.at(-1)?.[0]).toBe("https://casa.example/mcp");
  });
});
