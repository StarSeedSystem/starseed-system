// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { planTelefonoEnComputador, sistemaAparato, type AparatoTelefono } from "@/lib/network/capacidades-nodo";

const listNeurons = vi.hoisted(() => vi.fn());
const abrirVentanaControl = vi.hoisted(() => vi.fn(() => true));
vi.mock("@/lib/neurons/neurons", () => ({ listNeurons }));
vi.mock("@/components/control-remoto/anfitrion-control", () => ({ abrirVentanaControl }));

import { TarjetaTelefonoComputador } from "@/components/connectivity/tarjeta-telefono-computador";

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)";
const aparato = (p: Partial<AparatoTelefono>): AparatoTelefono => ({ id: "n1", nombre: "Mac", plataforma: "macOS", enLinea: true, ...p });
const agente = (ua: string) => vi.spyOn(navigator, "userAgent", "get").mockReturnValue(ua);

describe("planTelefonoEnComputador", () => {
  it("reconoce cada sistema y aparta teles y Chromebooks", () => {
    expect(["macOS", "macos", "Windows", "Linux", "Android", "iOS", "iPadOS", "desconocido"].map(sistemaAparato))
      .toEqual(["macos", "macos", "windows", "linux", "android", "ios", "ios", "otro"]);
    expect(sistemaAparato("Mozilla/5.0 (Linux; Tizen 7.0) SmartTV")).toBe("otro");
    expect(sistemaAparato("Mozilla/5.0 (X11; CrOS x86_64)")).toBe("otro");
  });

  it("en computador y en Android se instala aquí y nombra al compañero en línea", () => {
    const movil = aparato({ id: "a", nombre: "Pixel", plataforma: "Android" });
    const viejo = aparato({ id: "b", nombre: "Viejo", plataforma: "Android", enLinea: false });
    expect(planTelefonoEnComputador("windows", [viejo, movil])).toMatchObject({ modo: "aqui", companero: { nombre: "Pixel" } });
    expect(planTelefonoEnComputador("android", [aparato({})]).texto).toContain("«Mac»");
    expect(planTelefonoEnComputador("linux", [])).toMatchObject({ modo: "aqui", companero: null });
  });

  it("donde no cabe usa otro computador propio en línea, nunca un servidor sin escritorio", () => {
    const a1 = aparato({ id: "s", nombre: "A1", plataforma: "Linux", servidor: true });
    expect(planTelefonoEnComputador("ios", [a1, aparato({})])).toMatchObject({ modo: "desde-otro", aparato: { nombre: "Mac" } });
    expect(planTelefonoEnComputador("otro", [a1]).modo).toBe("no-disponible");
    expect(planTelefonoEnComputador("ios", [aparato({ enLinea: false })]).texto).toContain("no está en línea");
  });
});

describe("TarjetaTelefonoComputador", () => {
  beforeEach(() => { listNeurons.mockReset().mockResolvedValue([]); abrirVentanaControl.mockClear(); });
  afterEach(() => { cleanup(); vi.restoreAllMocks(); });
  const abrir = () => fireEvent.click(screen.getByRole("button", { name: /Tu teléfono en el computador/ }));
  const mac = { id: "mac-1", name: "Mac", kind: "laptop", online: true, capabilities: { platform: "macOS" } };

  it("no consulta nada hasta abrirla y luego ofrece la descarga oficial", async () => {
    agente("Mozilla/5.0 (Windows NT 10.0; Win64; x64)");
    render(<TarjetaTelefonoComputador />);
    expect(listNeurons).not.toHaveBeenCalled();
    abrir();
    expect(await screen.findByRole("link", { name: /descarga oficial/ })).toHaveAttribute("href", "https://github.com/offhive/nectarlink/releases/latest");
    expect(screen.getByText(/Ocupa unos \d+ MB/)).toBeInTheDocument();
  });

  it("en iPhone abre el control del computador propio", async () => {
    agente(IPHONE);
    listNeurons.mockResolvedValue([mac]);
    render(<TarjetaTelefonoComputador />);
    abrir();
    fireEvent.click(await screen.findByRole("button", { name: /Controlar «Mac»/ }));
    await vi.waitFor(() => expect(abrirVentanaControl).toHaveBeenCalledWith("mac-1", "Mac"));
  });

  it("un iPad que se presenta como Mac no recibe la descarga de Mac", async () => {
    agente("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15");
    Object.defineProperty(navigator, "maxTouchPoints", { value: 5, configurable: true });
    try {
      render(<TarjetaTelefonoComputador />);
      abrir();
      expect(await screen.findByText(/Este aparato no puede ejecutarlo/)).toBeInTheDocument();
      expect(screen.queryByRole("link", { name: /descarga oficial/ })).toBeNull();
    } finally {
      Reflect.deleteProperty(navigator, "maxTouchPoints");
    }
  });

  it("al reabrirla vuelve a mirar qué aparatos están en línea", async () => {
    agente(IPHONE);
    listNeurons.mockResolvedValueOnce([{ ...mac, online: false }]).mockResolvedValueOnce([mac]);
    render(<TarjetaTelefonoComputador />);
    abrir();
    expect(await screen.findByText(/no está en línea/)).toBeInTheDocument();
    abrir();
    abrir();
    expect(await screen.findByRole("button", { name: /Controlar «Mac»/ })).toBeInTheDocument();
  });

  it("una lectura lenta que llega tarde no pisa a la más reciente", async () => {
    agente(IPHONE);
    let soltarVieja: (lista: unknown[]) => void = () => undefined;
    listNeurons.mockReturnValueOnce(new Promise((r) => { soltarVieja = r; })).mockResolvedValueOnce([mac]);
    render(<TarjetaTelefonoComputador />);
    abrir();
    await vi.waitFor(() => expect(listNeurons).toHaveBeenCalledTimes(1));
    abrir();
    abrir();
    expect(await screen.findByRole("button", { name: /Controlar «Mac»/ })).toBeInTheDocument();
    await act(async () => { soltarVieja([{ ...mac, online: false }]); await new Promise((r) => setTimeout(r, 20)); });
    expect(screen.queryByText(/no está en línea/)).toBeNull();
  });

  it("si falla la lista de aparatos, sigue sirviendo", async () => {
    agente("Mozilla/5.0 (X11; Linux x86_64)");
    listNeurons.mockRejectedValue(new Error("sin red"));
    render(<TarjetaTelefonoComputador />);
    abrir();
    expect(await screen.findByRole("link", { name: /descarga oficial/ })).toBeInTheDocument();
  });
});
