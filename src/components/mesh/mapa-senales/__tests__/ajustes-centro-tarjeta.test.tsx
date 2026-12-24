/**
 * «Mi neurona» en el centro del radar: la tarjeta (nombre, perfil, estado del radar, botón de ajustes) y
 * los ajustes (guardar el nombre con sus tres desenlaces, privacidad del radar público sobre el
 * almacén real de la malla y «así te ven las demás cuentas»). Lo pesado de otras secciones
 * (internet compartido, red compartida, identidad del aparato) se sustituye por dobles; la privacidad
 * y el centro corren de verdad.
 */
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

const h = vi.hoisted(() => ({
  setNombre: vi.fn(),
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), message: vi.fn() },
}));

vi.mock("sonner", () => ({ toast: h.toast }));
vi.mock("next/dynamic", () => ({ default: () => () => null }));
vi.mock("./../internet/seccion-internet", () => ({ SeccionInternet: () => null }));
vi.mock("../internet/seccion-internet", () => ({ SeccionInternet: () => null }));
vi.mock("../internet/interruptor-modo-banco", () => ({ InterruptorModoBanco: () => <div data-testid="interruptor-banco" /> }));
vi.mock("../internet/sugerencia-modo-banco", () => ({ SugerenciaModoBanco: () => null }));
vi.mock("@/components/neurons/selector-color-aparato", () => ({ SelectorColorAparato: () => null }));
vi.mock("@/components/settings/neurons/use-comprobacion-id", () => ({ useComprobacionId: () => ({ estado: "quieto", sugerencias: [], motivo: null }) }));
vi.mock("@/lib/neurons/neurons", async (orig) => ({
  ...(await orig<typeof import("@/lib/neurons/neurons")>()),
  setNeuronName: (...a: unknown[]) => h.setNombre(...a),
  listNeurons: async () => [],
  thisDeviceId: () => "dev-test",
  nombreEsteAparato: () => "Mi aparato",
  idUnicoEsteAparato: () => "mi-aparato",
  colorEsteAparato: () => "#38bdf8",
  avisoIdEsteAparato: () => null,
}));

import { construirCentro } from "@/lib/senales/centro";
import { DEFAULT_MESH_PRIVACY, getMeshPrivacy, setMeshPrivacy } from "@/ai/astraura/mesh/privacy";
import { EVENTO_ABRIR_ASISTENTE } from "@/lib/nativa/permisos-inicio";
import { AjustesNeurona, TarjetaCentro } from "../ajustes-centro";

function centroDe(o: { nombre?: string; perfil?: { nombre: string; usuario?: string | null } | null } = {}) {
  return construirCentro({
    yo: { neuronaId: "n1", nombre: o.nombre ?? "", plataforma: "desktop", medio: { id: "m1", tipo: "navegador", etiqueta: "Chrome" }, senales: null, radio: { estado: "sin-radio", transporte: null, nodos: 0, region: null, gps: false, simulador: false } },
    perfil: o.perfil === undefined ? null : o.perfil === null ? null : { nombre: o.perfil.nombre, usuario: o.perfil.usuario ?? null, fotoUrl: null, avatar3dUrl: null } as never,
    medios: [], senalesOidas: 3, senalesCompartidas: 0, privacidad: getMeshPrivacy(), internetPublico: true, ligero: true, reducido: false,
  });
}

beforeEach(() => {
  window.localStorage.clear();
  setMeshPrivacy({ ...DEFAULT_MESH_PRIVACY });
  Object.values(h.toast).forEach((f) => f.mockReset());
  h.setNombre.mockReset();
});
afterEach(() => cleanup());

describe("TarjetaCentro", () => {
  it("sin nombre ni perfil lo dice, y el botón de ajustes avisa y refleja si está abierto", () => {
    const onAjustes = vi.fn();
    const { rerender } = render(<TarjetaCentro centro={centroDe()} abierta={false} onAjustes={onAjustes} />);
    expect(screen.getByText("Esta neurona")).toBeInTheDocument();
    expect(screen.getByText("sin nombre")).toBeInTheDocument();
    expect(screen.getByText("Sin perfil cargado")).toBeInTheDocument();
    const b = screen.getByRole("button", { name: /Ajustes de mi neurona/ });
    expect(b).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(b);
    expect(onAjustes).toHaveBeenCalledTimes(1);
    rerender(<TarjetaCentro centro={centroDe()} abierta onAjustes={onAjustes} />);
    expect(screen.getByRole("button", { name: /Ajustes de mi neurona/ })).toHaveAttribute("aria-expanded", "true");
  });

  it("con nombre y perfil los enseña (con el usuario sin @ repetido)", () => {
    render(<TarjetaCentro centro={centroDe({ nombre: "Familia Luz", perfil: { nombre: "Ana", usuario: "@ana" } })} abierta={false} onAjustes={vi.fn()} compacto />);
    expect(screen.getByText("Familia Luz")).toBeInTheDocument();
    expect(screen.queryByText("sin nombre")).toBeNull();
    expect(screen.getByText(/Perfil: Ana · @ana$/)).toBeInTheDocument();
  });

  it.each([
    ["anonymous", /anónima en el radar/],
    ["visible", /visible en el radar/],
    ["off", /oculta del radar/],
  ] as const)("el estado del radar «%s» se dice con palabras", (modo, texto) => {
    setMeshPrivacy({ publicRadar: modo });
    render(<TarjetaCentro centro={centroDe()} abierta={false} onAjustes={vi.fn()} />);
    expect(screen.getByText(texto)).toBeInTheDocument();
  });
});

describe("AjustesNeurona", () => {
  const pintar = (o: { sinNombre?: boolean } = {}) => {
    const onNombre = vi.fn();
    const onVerPublicos = vi.fn();
    render(<AjustesNeurona centro={centroDe({ nombre: o.sinNombre ? "" : "Mi neurona" })} neuronaId="n1" verPublicos onVerPublicos={onVerPublicos} onNombre={onNombre} />);
    return { onNombre, onVerPublicos };
  };

  it("PIN1224D: en la app, los permisos de la neurona se abren desde aquí; en el navegador no se ofrecen", async () => {
    pintar();
    expect(screen.queryByTestId("repasar-permisos")).toBeNull();
    cleanup();
    const w = window as unknown as { __TAURI__?: unknown };
    w.__TAURI__ = { core: { invoke: vi.fn() } };
    const abrir = vi.fn();
    window.addEventListener(EVENTO_ABRIR_ASISTENTE, abrir);
    try {
      pintar();
      fireEvent.click(await screen.findByRole("button", { name: "Permisos de esta neurona" }));
      expect(abrir).toHaveBeenCalledTimes(1);
    } finally {
      window.removeEventListener(EVENTO_ABRIR_ASISTENTE, abrir);
      delete w.__TAURI__;
    }
  });

  it("el botón Guardar solo se activa con un nombre nuevo y no vacío", () => {
    pintar();
    const guardar = screen.getByRole("button", { name: "Guardar" });
    const campo = screen.getByLabelText(/Nombre de la neurona \(apellido compartido\)/);
    expect(guardar).toBeDisabled();
    fireEvent.change(campo, { target: { value: "   " } });
    expect(guardar).toBeDisabled();
    fireEvent.change(campo, { target: { value: "Mi neurona" } });
    expect(guardar).toBeDisabled(); // igual al actual
    fireEvent.change(campo, { target: { value: "Otro nombre" } });
    expect(guardar).toBeEnabled();
  });

  it("guardar con éxito avisa al mapa para pintarlo al momento y lo celebra", async () => {
    h.setNombre.mockResolvedValue({ ok: true, pending: false });
    const { onNombre } = pintar({ sinNombre: true });
    fireEvent.change(screen.getByLabelText(/Nombre de la neurona/), { target: { value: "  Familia Luz  " } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(h.toast.success).toHaveBeenCalled());
    expect(h.setNombre).toHaveBeenCalledWith("n1", "Familia Luz");
    expect(onNombre).toHaveBeenCalledWith("Familia Luz");
  });

  it("sin conexión el nombre queda «pendiente de sincronizar» (no se dice que se guardó en todos los aparatos)", async () => {
    h.setNombre.mockResolvedValue({ ok: false, pending: true });
    pintar({ sinNombre: true });
    fireEvent.change(screen.getByLabelText(/Nombre de la neurona/), { target: { value: "Offline" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(h.toast.info).toHaveBeenCalledWith("Pendiente de sincronizar", expect.anything()));
    expect(h.toast.success).not.toHaveBeenCalled();
  });

  it("si falla lo dice con el motivo, y si lanza una excepción no revienta", async () => {
    h.setNombre.mockResolvedValueOnce({ ok: false, pending: false, fallo: { message: "sin permiso" } });
    pintar({ sinNombre: true });
    fireEvent.change(screen.getByLabelText(/Nombre de la neurona/), { target: { value: "X" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(h.toast.error).toHaveBeenCalledWith("sin permiso"));
    h.setNombre.mockRejectedValueOnce(new Error("se cayó la red"));
    fireEvent.change(screen.getByLabelText(/Nombre de la neurona/), { target: { value: "Y" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(h.toast.error).toHaveBeenCalledWith("se cayó la red"));
  });

  it("Enter en el campo también guarda", async () => {
    h.setNombre.mockResolvedValue({ ok: true, pending: false });
    pintar({ sinNombre: true });
    const campo = screen.getByLabelText(/Nombre de la neurona/);
    fireEvent.change(campo, { target: { value: "Con Enter" } });
    fireEvent.keyDown(campo, { key: "Enter" });
    await waitFor(() => expect(h.setNombre).toHaveBeenCalledWith("n1", "Con Enter"));
  });

  it("el modo del radar público se guarda en la privacidad real de la malla y se marca como elegido", async () => {
    pintar();
    const grupo = screen.getByRole("radiogroup", { name: "Cómo apareces en el radar público" });
    expect(within(grupo).getByRole("radio", { name: "Anónima" })).toHaveAttribute("aria-checked", "true");
    fireEvent.click(within(grupo).getByRole("radio", { name: "Visible" }));
    await waitFor(() => expect(getMeshPrivacy().publicRadar).toBe("visible"));
    expect(within(screen.getByRole("radiogroup", { name: "Cómo apareces en el radar público" })).getByRole("radio", { name: "Visible" })).toHaveAttribute("aria-checked", "true");
    fireEvent.click(within(screen.getByRole("radiogroup", { name: "Cómo apareces en el radar público" })).getByRole("radio", { name: "Oculta" }));
    await waitFor(() => expect(getMeshPrivacy().publicRadar).toBe("off"));
  });

  it("nombre, foto, aparato y GPS solo se pueden encender en modo «Visible»; la posición nunca viaja por defecto", async () => {
    pintar();
    const interruptor = (t: RegExp) => screen.getByRole("switch", { name: t });
    for (const t of [/nombre de mi neurona/, /foto de mi perfil/, /tipo de aparato/, /posición GPS/]) expect(interruptor(t)).toBeDisabled();
    expect(getMeshPrivacy().sharePosition).toBe(false);
    fireEvent.click(within(screen.getByRole("radiogroup", { name: "Cómo apareces en el radar público" })).getByRole("radio", { name: "Visible" }));
    await waitFor(() => expect(interruptor(/posición GPS/)).toBeEnabled());
    fireEvent.click(interruptor(/posición GPS/));
    await waitFor(() => expect(getMeshPrivacy().sharePosition).toBe(true));
    fireEvent.click(interruptor(/foto de mi perfil/));
    await waitFor(() => expect(getMeshPrivacy().shareAvatar).toBe(true));
  });

  it("«Visible para mis otras neuronas» apagado deja la neurona en privado", async () => {
    pintar();
    const sw = screen.getByRole("switch", { name: /Visible para mis otras neuronas/ });
    expect(sw).toHaveAttribute("aria-checked", "true");
    fireEvent.click(sw);
    await waitFor(() => expect(getMeshPrivacy().visibility).toBe("private"));
  });

  it("«Ver los datos públicos de otras cuentas» avisa con el valor nuevo", () => {
    const { onVerPublicos } = pintar();
    fireEvent.click(screen.getByRole("switch", { name: /Ver los datos públicos de otras cuentas/ }));
    expect(onVerPublicos).toHaveBeenCalledWith(false);
  });

  it("«Así te ven las demás cuentas» resume lo que cada modo comparte, sin inventar", async () => {
    pintar();
    const bloque = screen.getByLabelText("Así te ven las demás cuentas");
    expect(bloque).not.toHaveTextContent(/NaN|undefined/);
    fireEvent.click(within(screen.getByRole("radiogroup", { name: "Cómo apareces en el radar público" })).getByRole("radio", { name: "Oculta" }));
    await waitFor(() => expect(screen.getByLabelText("Así te ven las demás cuentas")).toHaveTextContent(/no emit|oculta|invisible/i));
  });
});
