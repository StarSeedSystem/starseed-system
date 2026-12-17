/**
 * Pestaña «Router» de Señales (RouterCenter): roles de red, generación de la config NetJSON (OpenWISP/OpenWrt),
 * comprobador de compatibilidad con OpenWrt, controlador OpenWISP y antenas de telecomunicaciones
 * (añadir, quitar, editar). Usa los almacenes reales (localStorage de jsdom); solo se sustituye la red de OpenWISP.
 */
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

const h = vi.hoisted(() => ({ auth: vi.fn(), push: vi.fn() }));

vi.mock("@/components/network/routers-malla-panel", () => ({
  RoutersMallaPanel: () => <div data-testid="routers-malla" />,
}));
vi.mock("@/lib/network/neuron-network", async (orig) => {
  const real = await orig<typeof import("@/lib/network/neuron-network")>();
  return { ...real, owAuth: (...a: unknown[]) => h.auth(...a), owPushConfig: (...a: unknown[]) => h.push(...a) };
});

import { RouterCenter } from "../router-center";
import { listAntennas, getNetworkConfig, upsertAntenna } from "@/lib/network/neuron-network";

const N = "n-test";
const ver = (nombre: string | RegExp) => screen.getByRole("button", { name: nombre });
const rol = (titulo: string) => fireEvent.click(screen.getByText(titulo).closest("button")!);
const escribir = (ph: string | RegExp, v: string) => fireEvent.change(screen.getByPlaceholderText(ph), { target: { value: v } });

beforeEach(() => {
  window.localStorage.clear();
  h.auth.mockReset(); h.push.mockReset();
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("Router · rol de red", () => {
  it("sin rol no enseña campos de red; elegir un rol los enseña y lo guarda", async () => {
    render(<RouterCenter neuronId={N} />);
    expect(screen.queryByPlaceholderText("StarSeedNet")).toBeNull();
    rol("Router");
    expect(screen.getByPlaceholderText("StarSeedNet")).toBeInTheDocument();
    await waitFor(() => expect(getNetworkConfig(N).role).toBe("router"));
    rol("Sin rol de red");
    expect(screen.queryByPlaceholderText("StarSeedNet")).toBeNull();
  });

  it("los cinco roles se pueden elegir y el elegido persiste al volver a abrir la pestaña", () => {
    const roles: [string, string][] = [
      ["Sin rol de red", "none"], ["Router", "router"], ["Punto de acceso", "access-point"],
      ["Nodo mesh (802.11s)", "mesh-node"], ["Gateway", "gateway"],
    ];
    const { unmount } = render(<RouterCenter neuronId={N} />);
    for (const [titulo, id] of roles) { rol(titulo); expect(getNetworkConfig(N).role).toBe(id); }
    unmount();
    render(<RouterCenter neuronId={N} />);
    expect(screen.getByText("Gateway").closest("button")!.className).toContain("border-amber-500/40");
  });

  it("los campos SSID, clave, mesh ID, LAN y OpenWISP se guardan por neurona sin pisar a otra", () => {
    render(<RouterCenter neuronId={N} />);
    rol("Router");
    escribir("StarSeedNet", "MiRed");
    escribir("mín. 8 caracteres", "clave-larga-1");
    escribir("starseed-mesh", "malla-1");
    escribir("192.168.1.1/24", "10.9.0.1/24");
    const c = getNetworkConfig(N);
    expect(c).toMatchObject({ role: "router", ssid: "MiRed", key: "clave-larga-1", meshId: "malla-1", lanCidr: "10.9.0.1/24" });
    expect(getNetworkConfig("otra")).toEqual({ role: "none" });
  });
});

describe("Router · generar NetJSON", () => {
  it("sin rol lo dice y no inventa configuración", () => {
    render(<RouterCenter neuronId={N} />);
    fireEvent.click(ver("Generar NetJSON"));
    expect(screen.getByText("Elige un rol de red primero.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Copiar" })).toBeNull();
  });

  it.each(["Router", "Punto de acceso", "Nodo mesh (802.11s)", "Gateway"])("rol «%s»: genera un JSON válido de OpenWrt con el nombre de la neurona", (titulo) => {
    const { container } = render(<RouterCenter neuronId={N} />);
    rol(titulo);
    escribir("StarSeedNet", "MiRed");
    fireEvent.click(ver("Generar NetJSON"));
    const pre = container.querySelector("pre")!;
    const cfg = JSON.parse(pre.textContent!);
    expect(cfg.general.hostname).toBe("starseed-n-test");
    expect(screen.getByText(/Config NetJSON generada/)).toBeInTheDocument();
  });

  it("el nombre de la neurona se sanea para ser un hostname válido", () => {
    const { container } = render(<RouterCenter neuronId="Mac de Maggasukha_01" />);
    rol("Router");
    fireEvent.click(ver("Generar NetJSON"));
    expect(JSON.parse(container.querySelector("pre")!.textContent!).general.hostname).toBe("starseed-Mac-de-Maggasukha-01");
  });

  it("Copiar usa el portapapeles; si no hay permiso lo explica", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    const { container } = render(<RouterCenter neuronId={N} />);
    rol("Gateway");
    fireEvent.click(ver("Generar NetJSON"));
    fireEvent.click(ver("Copiar"));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(container.querySelector("pre")!.textContent));
    expect(await screen.findByText("Copiado al portapapeles.")).toBeInTheDocument();
    writeText.mockRejectedValueOnce(new Error("denegado"));
    fireEvent.click(ver("Copiar"));
    expect(await screen.findByText(/No pude copiar/)).toBeInTheDocument();
  });
});

describe("Router · compatibilidad con OpenWrt", () => {
  it("sin fabricante y modelo no responde nada (no adivina)", () => {
    render(<RouterCenter neuronId={N} />);
    fireEvent.click(ver("Comprobar"));
    expect(screen.queryByText(/Estado:/)).toBeNull();
    escribir(/fabricante/, "TP-Link");
    fireEvent.click(ver("Comprobar"));
    expect(screen.queryByText(/Estado:/)).toBeNull();
  });

  it("modelo que no consta en la tabla: «desconocido» con pasos y aviso de flasheo, sin enlace inventado", () => {
    render(<RouterCenter neuronId={N} />);
    escribir(/fabricante/, "TP-Link");
    escribir(/modelo/, "Archer C7");
    fireEvent.click(ver("Comprobar"));
    expect(screen.getByText("desconocido")).toBeInTheDocument();
    expect(screen.getByText(/No consta en la tabla de hardware/)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /openwrt/i })).toBeNull();
  });

  it("router de operador: «bloqueado-operador» con la alternativa del router detrás en puente", () => {
    render(<RouterCenter neuronId={N} />);
    escribir(/fabricante/, "Movistar");
    escribir(/modelo/, "HGU");
    fireEvent.click(screen.getByLabelText(/router que me dio mi operador/));
    fireEvent.click(ver("Comprobar"));
    expect(screen.getByText("bloqueado-operador")).toBeInTheDocument();
    expect(screen.getByText(/modo puente/)).toBeInTheDocument();
  });
});

describe("Router · controlador OpenWISP", () => {
  it("«Enviar configuración» está desactivado hasta conectar", () => {
    render(<RouterCenter neuronId={N} />);
    expect(ver("Enviar configuración")).toBeDisabled();
  });

  it("conectar sin URL lo pide; con URL y credenciales guarda el token y habilita el envío", async () => {
    h.auth.mockResolvedValue({ ok: true, data: { token: "tk" } });
    render(<RouterCenter neuronId={N} />);
    fireEvent.click(ver("Conectar"));
    expect(screen.getByText("Pon la URL del controlador OpenWISP primero.")).toBeInTheDocument();
    expect(h.auth).not.toHaveBeenCalled();
    escribir("https://openwisp.mi-red.org", "https://ow.example");
    escribir("usuario", "admin");
    escribir("contraseña", "pw");
    fireEvent.click(ver("Conectar"));
    await waitFor(() => expect(h.auth).toHaveBeenCalledWith("https://ow.example", "admin", "pw"));
    expect(await screen.findByText(/Conectado a OpenWISP/)).toBeInTheDocument();
    expect(ver("Enviar configuración")).not.toBeDisabled();
  });

  it("si la autenticación falla enseña el motivo y deja el envío desactivado", async () => {
    h.auth.mockResolvedValue({ ok: false, error: "credenciales incorrectas" });
    render(<RouterCenter neuronId={N} />);
    escribir("https://openwisp.mi-red.org", "https://ow.example");
    fireEvent.click(ver("Conectar"));
    expect(await screen.findByText(/No pude autenticar en OpenWISP: credenciales incorrectas/)).toBeInTheDocument();
    expect(ver("Enviar configuración")).toBeDisabled();
  });

  it("enviar sin id de dispositivo avisa de lo que falta; con id llama al controlador", async () => {
    h.auth.mockResolvedValue({ ok: true, data: { token: "tk" } });
    h.push.mockResolvedValue({ ok: true });
    render(<RouterCenter neuronId={N} />);
    escribir("https://openwisp.mi-red.org", "https://ow.example");
    fireEvent.click(ver("Conectar"));
    await screen.findByText(/Conectado a OpenWISP/);
    fireEvent.click(ver("Enviar configuración"));
    expect(screen.getByText(/Necesito URL del controlador, sesión conectada y el id del dispositivo/)).toBeInTheDocument();
    expect(h.push).not.toHaveBeenCalled();
    escribir(/id del dispositivo en OpenWISP/, "dev-7");
    fireEvent.click(ver("Enviar configuración"));
    await waitFor(() => expect(h.push).toHaveBeenCalledWith("https://ow.example", "tk", "dev-7", []));
  });

  it("honestidad: el envío solo asigna plantillas (hoy ninguna); no afirma haber enviado la NetJSON generada", async () => {
    h.auth.mockResolvedValue({ ok: true, data: { token: "tk" } });
    h.push.mockResolvedValue({ ok: true });
    render(<RouterCenter neuronId={N} />);
    escribir("https://openwisp.mi-red.org", "https://ow.example");
    escribir(/id del dispositivo en OpenWISP/, "dev-7");
    fireEvent.click(ver("Conectar"));
    await screen.findByText(/Conectado a OpenWISP/);
    fireEvent.click(ver("Enviar configuración"));
    expect(await screen.findByText(/sin plantillas/)).toBeInTheDocument();
    expect(screen.queryByText("Configuración enviada al controlador.")).toBeNull();
  });

  it("un error del controlador al enviar se enseña tal cual, sin decir que se envió", async () => {
    h.auth.mockResolvedValue({ ok: true, data: { token: "tk" } });
    h.push.mockResolvedValue({ ok: false, error: "403 prohibido" });
    render(<RouterCenter neuronId={N} />);
    escribir("https://openwisp.mi-red.org", "https://ow.example");
    escribir(/id del dispositivo en OpenWISP/, "dev-7");
    fireEvent.click(ver("Conectar"));
    await screen.findByText(/Conectado a OpenWISP/);
    fireEvent.click(ver("Enviar configuración"));
    expect(await screen.findByText("Error al enviar: 403 prohibido.")).toBeInTheDocument();
  });
});

describe("Router · antenas de telecomunicaciones", () => {
  const cuadro = () => screen.getByText("Antenas y señales de esta neurona").closest("div.rounded-xl")! as HTMLElement;

  it("sin antenas lo dice; añadir sin nombre no hace nada", () => {
    render(<RouterCenter neuronId={N} />);
    expect(screen.getByText("Sin antenas registradas todavía.")).toBeInTheDocument();
    fireEvent.click(within(cuadro()).getByRole("button", { name: "Añadir" }));
    expect(listAntennas()).toEqual([]);
  });

  it("añade una antena con su tipo y dBm, la enseña, la persiste y se puede quitar", async () => {
    const { unmount } = render(<RouterCenter neuronId={N} />);
    escribir("nombre / operador", "  Torre Norte ");
    fireEvent.change(within(cuadro()).getByRole("combobox"), { target: { value: "cell-tower" } });
    escribir("dBm", "-95");
    fireEvent.click(within(cuadro()).getByRole("button", { name: "Añadir" }));
    expect(within(cuadro()).getByText("Torre Norte")).toBeInTheDocument();
    expect(within(cuadro()).getByText("Torre celular · -95 dBm")).toBeInTheDocument();
    expect(listAntennas()[0]).toMatchObject({ label: "Torre Norte", kind: "cell-tower", dbm: -95, neuronId: N });
    // el formulario se limpia
    expect(screen.getByPlaceholderText("nombre / operador")).toHaveValue("");
    unmount();
    render(<RouterCenter neuronId={N} />);
    expect(within(cuadro()).getByText("Torre Norte")).toBeInTheDocument();
    fireEvent.click(within(cuadro()).getByRole("button", { name: "Quitar" }));
    expect(within(cuadro()).queryByText("Torre Norte")).toBeNull();
    expect(listAntennas()).toEqual([]);
    expect(screen.getByText("Sin antenas registradas todavía.")).toBeInTheDocument();
  });

  it("sin dBm no se enseña ningún número (no se inventa potencia)", () => {
    render(<RouterCenter neuronId={N} />);
    escribir("nombre / operador", "AP del vecino");
    fireEvent.click(within(cuadro()).getByRole("button", { name: "Añadir" }));
    expect(screen.getByText("AP WiFi", { selector: "span" })).toBeInTheDocument();
    expect(cuadro().textContent).not.toMatch(/dBm/);
    expect(listAntennas()[0].dbm).toBeUndefined();
  });

  it("un dBm que no es un número no se guarda como NaN ni se pinta «NaN dBm»", () => {
    render(<RouterCenter neuronId={N} />);
    escribir("nombre / operador", "AP raro");
    escribir("dBm", "fuerte");
    fireEvent.click(within(cuadro()).getByRole("button", { name: "Añadir" }));
    expect(cuadro().textContent).not.toMatch(/NaN/);
    expect(listAntennas()[0].dbm ?? null).toBeNull();
  });

  it("solo se ven las antenas de esta neurona y las que no tienen dueña", () => {
    upsertAntenna({ id: "a1", kind: "wisp-ap", label: "Mía", neuronId: N });
    upsertAntenna({ id: "a2", kind: "lora-gateway", label: "De otra", neuronId: "otra" });
    upsertAntenna({ id: "a3", kind: "satellite", label: "Detectada" });
    render(<RouterCenter neuronId={N} />);
    expect(within(cuadro()).getByText("Mía")).toBeInTheDocument();
    expect(within(cuadro()).getByText("Detectada")).toBeInTheDocument();
    expect(within(cuadro()).queryByText("De otra")).toBeNull();
    expect(within(cuadro()).getByText("AP WISP", { selector: "span" })).toBeInTheDocument();
    expect(within(cuadro()).getByText("Satélite", { selector: "span" })).toBeInTheDocument();
  });

  it("un inventario guardado con datos corruptos no rompe la pestaña", () => {
    window.localStorage.setItem("starseed.network.antennas.v1", "{no es json");
    window.localStorage.setItem("starseed.network.roles.v1", "[1,2,3]");
    render(<RouterCenter neuronId={N} />);
    expect(screen.getByText("Sin antenas registradas todavía.")).toBeInTheDocument();
    expect(screen.getByTestId("routers-malla")).toBeInTheDocument();
  });
});
