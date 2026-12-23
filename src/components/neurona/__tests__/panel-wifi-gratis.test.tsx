import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const llamar = vi.fn();
const oyentes = new Map<string, (v: unknown) => void>();
let disponible = true;
let activo = false;
vi.mock("@/lib/nativa/puente", () => ({
  puenteNativo: () => ({
    get disponible() { return disponible; },
    llamar,
    escuchar: async (evento: string, cb: (v: unknown) => void) => { oyentes.set(evento, cb); return () => oyentes.delete(evento); },
  }),
}));
vi.mock("@/lib/malla/internet-gratuito/ajustes", () => ({ leerGratuito: () => ({}), gratuitoActivo: () => activo }));
import { PanelWifiGratis } from "../panel-wifi-gratis";

const TELEFONO = "AA:BB:CC:DD:EE:01";
const detalle = { faltan: [], bluetooth: true, telefono: null, usa_telefono: false, al_dia: true, modo: "esperar", motivo: "Su única antena trae el internet.", sirve_telefono: true };
const navegador = (ua: string) => vi.spyOn(window.navigator, "userAgent", "get").mockReturnValue(ua);

describe("PanelWifiGratis (INT1222-V)", () => {
  beforeEach(() => { disponible = true; activo = true; oyentes.clear(); llamar.mockReset(); });
  afterEach(() => { cleanup(); vi.restoreAllMocks(); });

  it("en la web, sin aceptar los términos, sin antena o con una app anterior no pinta nada", async () => {
    disponible = false;
    const web = render(<PanelWifiGratis />);
    disponible = true;
    activo = false;
    const sinTerminos = render(<PanelWifiGratis />);
    expect(llamar).not.toHaveBeenCalled();
    activo = true;
    llamar.mockResolvedValueOnce({ ok: false, motivo: "no existe" }).mockResolvedValue({ ok: true, valor: { activo: false, antena: false, detalle } });
    const anterior = render(<PanelWifiGratis />);
    const sinAntena = render(<PanelWifiGratis />);
    await waitFor(() => expect(llamar).toHaveBeenCalledTimes(2));
    await act(async () => {});
    for (const r of [web, sinTerminos, anterior, sinAntena]) expect(r.container.innerHTML).toBe("");
  });

  it("nodo sin cable: vincula el teléfono, enseña lo que dice el guion y lo enciende con él", async () => {
    let telefono: string | null = null;
    let encendido = false;
    let terminar = (_: unknown) => {};
    llamar.mockImplementation((orden: string, args?: { activo: boolean }) => {
      if (orden === "wifi_gratis_vincular") return new Promise((r) => (terminar = r));
      if (orden === "wifi_gratis_fijar") { encendido = args!.activo; return Promise.resolve({ ok: true, valor: true }); }
      return Promise.resolve({ ok: true, valor: { activo: encendido, antena: true, detalle: { ...detalle, telefono } } });
    });
    render(<PanelWifiGratis />);
    fireEvent.click(await screen.findByRole("button", { name: "Vincular un teléfono" }));
    act(() => oyentes.get("wifi-gratis:linea")!("Toca Vincular en el teléfono."));
    expect(screen.getByRole("status").textContent).toContain("Toca Vincular en el teléfono.");
    expect(screen.getByRole("button", { name: "Encender" }).hasAttribute("disabled")).toBe(true);
    telefono = TELEFONO;
    await act(async () => terminar({ ok: true, valor: true }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Vincular un teléfono" })).toBeNull());
    fireEvent.click(screen.getByRole("button", { name: "Encender" }));
    await screen.findByRole("button", { name: "Apagar" });
    expect(llamar).toHaveBeenCalledWith("wifi_gratis_fijar", { activo: true, telefono: TELEFONO });
  });

  it("cerrar el diálogo de administrador no se da por hecho", async () => {
    llamar.mockImplementation(async (orden: string) => (orden === "wifi_gratis_fijar" ? { ok: true, valor: false } : { ok: true, valor: { activo: false, antena: true, detalle } }));
    render(<PanelWifiGratis />);
    fireEvent.click(await screen.findByRole("button", { name: "Encender" }));
    expect((await screen.findByText(/No se cambió nada/)).textContent).toContain("sin aceptar");
    expect(screen.getByRole("button", { name: "Encender" })).toBeTruthy();
  });

  it("Android: abre las dos pantallas del sistema, y solo si la app sabe abrirlas", async () => {
    navegador("Mozilla/5.0 (Linux; Android 16)");
    llamar.mockResolvedValue({ ok: true, valor: { estados: {}, paneles: ["bateria"] } });
    const vieja = render(<PanelWifiGratis />);
    await waitFor(() => expect(llamar).toHaveBeenCalled());
    await act(async () => {});
    expect(vieja.container.innerHTML).toBe("");
    llamar.mockResolvedValue({ ok: true, valor: { estados: {}, paneles: ["compartir-wifi", "vincular-bluetooth"] } });
    render(<PanelWifiGratis />);
    fireEvent.click(await screen.findByRole("button", { name: /Abrir Bluetooth/ }));
    fireEvent.click(screen.getByRole("button", { name: /Abrir anclaje a red/ }));
    await waitFor(() => expect(llamar).toHaveBeenCalledWith("permisos_sistema_abrir", { id: "compartir-wifi" }));
    expect(llamar).toHaveBeenCalledWith("permisos_sistema_abrir", { id: "vincular-bluetooth" });
    expect(llamar).not.toHaveBeenCalledWith("wifi_gratis_estado", expect.anything());
  });
});
