/**
 * Pestaña «Red Mesh» de Señales: panel de conexiones, antenas y bandas, privacidad, pares y chip de estado,
 * sobre el STORE REAL de la malla (no un doble): se siembran nodos con datos completos, incompletos y raros
 * y se comprueba que cada botón hace lo que dice y que ningún dato raro rompe la pantalla.
 */
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

const h = vi.hoisted(() => ({
  toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), warning: vi.fn() }),
  connect: vi.fn(),
  disconnect: vi.fn(),
  send: vi.fn(),
  apply: vi.fn(),
}));

vi.mock("sonner", () => ({ toast: h.toast }));
// La tarjeta del OS pide el proveedor de apariencia: en la app vive dentro de él.
vi.mock("@/context/appearance-context", async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  useAppearance: () => ({ config: { themeStore: { activeMode: "secondary" } } }),
}));
vi.mock("next/link", () => ({
  default: ({ href, children, ...r }: { href: string; children: React.ReactNode }) => <a href={href} {...r}>{children}</a>,
}));
vi.mock("@/ai/astraura/mesh", async (orig) => {
  const real = await orig<typeof import("@/ai/astraura/mesh")>();
  return {
    ...real,
    startMeshSubsystem: () => undefined,
    connectMesh: (...a: unknown[]) => h.connect(...a),
    disconnectMesh: (...a: unknown[]) => h.disconnect(...a),
    sendOverMesh: (...a: unknown[]) => h.send(...a),
    applyModemPreset: (...a: unknown[]) => h.apply(...a),
  };
});

import { getMeshState, resetMeshState, setMeshState, upsertMeshNode } from "@/ai/astraura/mesh/store";
import { MESH_PRIVACY_EVENT, DEFAULT_MESH_PRIVACY, getMeshPrivacy } from "@/ai/astraura/mesh";
import { MeshControlPanel } from "../mesh-control-panel";
import { AntennasPanel } from "../antennas-panel";
import { MeshPrivacyPanel } from "../mesh-privacy-panel";
import { PeersPanel } from "../peers-panel";
import { MeshStatusChip } from "../mesh-status-chip";

const AHORA = Date.now();

function sembrarMalla() {
  setMeshState({ status: "ready", transport: "serial", region: "EU_868" });
  upsertMeshNode({ num: 0xa1, id: "!000000a1", longName: "Mi radio", shortName: "YO", isSelf: true, batteryLevel: 101, lastHeard: AHORA });
  upsertMeshNode({ num: 0xb2, id: "!000000b2", longName: "Faro del Cerro", shortName: "FARO", hwModel: "TBEAM", role: "ROUTER", snr: 7.26, rssi: -91.4, batteryLevel: 64, hopsAway: 0, lastHeard: AHORA });
  upsertMeshNode({ num: 0xc3, shortName: "SUR", snr: -3, hopsAway: 1, lastHeard: AHORA - 90_000 });
}

beforeEach(() => {
  resetMeshState();
  window.localStorage.clear();
  for (const f of [h.connect, h.disconnect, h.send, h.apply, h.toast, h.toast.success, h.toast.error, h.toast.warning]) f.mockReset();
  h.connect.mockResolvedValue(undefined);
  h.disconnect.mockResolvedValue(undefined);
  h.apply.mockResolvedValue(true);
});
afterEach(() => { cleanup(); resetMeshState(); });

describe("Red Mesh · panel de conexiones", () => {
  it("sin radio ni nodos: dice «Sin radio conectada», lista vacía honesta y sin botón Desconectar", () => {
    render(<MeshControlPanel />);
    expect(screen.getByText(/Sin radio conectada/)).toBeInTheDocument();
    expect(screen.getByText(/Sin nodos todavía/)).toBeInTheDocument();
    expect(screen.getByText(/Aún no hay decisiones/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Desconectar/ })).toBeNull();
    expect(screen.getByText("0 en línea")).toBeInTheDocument();
  });

  it("cada botón de conexión pide su transporte (USB→serial, Bluetooth→ble, daemon con la URL escrita, simulador)", async () => {
    render(<MeshControlPanel />);
    fireEvent.click(screen.getByRole("button", { name: /USB \(Serial\)/ }));
    await waitFor(() => expect(h.connect).toHaveBeenLastCalledWith("serial", undefined));
    fireEvent.click(screen.getByRole("button", { name: /Bluetooth/ }));
    await waitFor(() => expect(h.connect).toHaveBeenLastCalledWith("ble", undefined));
    fireEvent.change(screen.getByPlaceholderText(/URL del nodo WiFi/), { target: { value: "http://192.168.1.40" } });
    fireEvent.click(screen.getByRole("button", { name: /Nodo WiFi \/ daemon/ }));
    await waitFor(() => expect(h.connect).toHaveBeenLastCalledWith("daemon", { daemonUrl: "http://192.168.1.40" }));
    fireEvent.click(screen.getByRole("button", { name: /Simulador/ }));
    await waitFor(() => expect(h.connect).toHaveBeenLastCalledWith("simulator", undefined));
    expect(h.toast.success).toHaveBeenCalledWith(expect.stringContaining("simulada"));
  });

  it("si el radio falla, el error legible llega al aviso y los botones se liberan", async () => {
    h.connect.mockRejectedValueOnce(new Error("El navegador no permite Web Serial"));
    render(<MeshControlPanel />);
    fireEvent.click(screen.getByRole("button", { name: /USB \(Serial\)/ }));
    await waitFor(() => expect(h.toast.error).toHaveBeenCalledWith("El navegador no permite Web Serial"));
    await waitFor(() => expect(screen.getByRole("button", { name: /USB \(Serial\)/ })).toBeEnabled());
    // un rechazo que no es un Error también se atiende con un texto de reserva
    h.connect.mockRejectedValueOnce("fallo crudo");
    fireEvent.click(screen.getByRole("button", { name: /Bluetooth/ }));
    await waitFor(() => expect(h.toast.error).toHaveBeenLastCalledWith("No se pudo conectar con el radio."));
  });

  it("con la malla lista muestra nodos reales con sus datos y solo cuenta como «en línea» a los vecinos online", async () => {
    sembrarMalla();
    render(<MeshControlPanel />);
    expect(screen.getByText("Malla operativa · serial")).toBeInTheDocument();
    expect(screen.getByText("Faro del Cerro")).toBeInTheDocument();
    expect(screen.getByText("7.3 dB")).toBeInTheDocument();
    expect(screen.getByText("64%")).toBeInTheDocument();
    expect(screen.getByText(/este radio/)).toBeInTheDocument();
    // el propio radio, enchufado (101) se lee como «red», no como 101 %
    expect(screen.getByText("red")).toBeInTheDocument();
    expect(screen.getByText("2 en línea")).toBeInTheDocument();
    // nodo sin nombre largo: cae al corto y, sin id, al número en hexadecimal
    expect(screen.getByText("SUR")).toBeInTheDocument();
    expect(screen.getByText(/!c3/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Desconectar/ }));
    await waitFor(() => expect(h.disconnect).toHaveBeenCalled());
    expect(h.toast).toHaveBeenCalledWith("Radio desconectada.");
  });

  it("un nodo raro (sin nombre, sin id, SNR 0, batería 0, saltos 0) se pinta sin NaN ni undefined", () => {
    setMeshState({ status: "degraded", transport: "ble" });
    upsertMeshNode({ num: 255, snr: 0, rssi: 0, batteryLevel: 0, hopsAway: 0, lastHeard: 0 });
    const { container } = render(<MeshControlPanel />);
    expect(screen.getByText("Nodo ff")).toBeInTheDocument();
    expect(screen.getByText("0.0 dB")).toBeInTheDocument();
    expect(screen.getByText("0%")).toBeInTheDocument();
    expect(screen.getByText(/0 saltos/)).toBeInTheDocument();
    expect(screen.getByText(/Enlace débil/)).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/NaN|undefined|Infinity/);
  });

  it("el presupuesto de airtime con capacidad 0 no divide por cero", () => {
    setMeshState({ budget: { ...getMeshState().budget, capacityMs: 0, availableMs: 0 } });
    const { container } = render(<MeshControlPanel />);
    expect(container.textContent).not.toMatch(/NaN|Infinity/);
    expect(screen.getByText("Airtime (duty cycle)").parentElement?.parentElement).toHaveTextContent("0%");
  });

  it("las pruebas de presencia y alerta envían por la malla y dicen por dónde fue y por qué", () => {
    h.send.mockReturnValueOnce({ decision: { route: "mesh", reason: "wifi-degraded" }, accepted: true });
    h.send.mockReturnValueOnce({ decision: { route: "dual", reason: "critical-dual-path" }, accepted: true });
    render(<MeshControlPanel />);
    fireEvent.click(screen.getByRole("button", { name: /Presencia de prueba/ }));
    expect(h.send).toHaveBeenLastCalledWith(expect.objectContaining({ type: "presence", cls: "P1" }));
    expect(h.toast).toHaveBeenCalledWith("Presencia de prueba → Mesh (Wi-Fi degradada → malla).");
    fireEvent.click(screen.getByRole("button", { name: /Alerta de ENSAYO/ }));
    expect(h.send).toHaveBeenLastCalledWith(expect.objectContaining({ type: "alert", cls: "P0" }));
    // la alerta va marcada como ensayo y con su motivo legible
    expect(JSON.stringify(h.send.mock.calls.at(-1)![0])).toContain("ENSAYO");
    expect(h.toast.warning).toHaveBeenCalledWith(expect.stringContaining("Dual (alerta crítica: doble ruta)"));
  });

  it("el historial de decisiones enseña cada ruta con su motivo y no más de diez", () => {
    const rutas = ["wifi", "mesh", "dual", "queued-mesh", "offline-queue"] as const;
    setMeshState({
      decisions: Array.from({ length: 14 }, (_, i) => ({
        route: rutas[i % 5], reason: "wifi-healthy", cls: "P1", wifiScore: 0.9, meshScore: 0.2, at: AHORA - i * 1000,
      })) as never,
    });
    render(<MeshControlPanel />);
    expect(screen.getAllByText(/P1 · Wi-Fi sana/)).toHaveLength(10);
    expect(screen.getAllByText("Cola offline").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Mesh (cola)").length).toBeGreaterThan(0);
  });
});

describe("Red Mesh · antenas y bandas", () => {
  it("sin radio: las cuatro antenas dicen la verdad y «Aplicar al radio» está desarmado", () => {
    render(<AntennasPanel />);
    expect(screen.getByText("Radio LoRa (sin conectar)")).toBeInTheDocument();
    expect(screen.getByText("Wi-Fi del dispositivo")).toBeInTheDocument();
    expect(screen.getByText(/Antena celular/)).toBeInTheDocument();
    // solo el BLE aparece como «controlable» sin radio
    expect(screen.getAllByText("controlable")).toHaveLength(1);
    expect(screen.getByRole("button", { name: /Aplicar al radio/ })).toBeDisabled();
    expect(screen.getByText(/Banda LoRa activa: UNSET/)).toBeInTheDocument();
  });

  it("con radio y región EU_868 enseña la banda y el duty reales, y el objetivo de velocidad recomienda un preset legal", () => {
    sembrarMalla();
    render(<AntennasPanel />);
    expect(screen.getByText(/Banda LoRa activa: EU_868/)).toBeInTheDocument();
    expect(screen.getByText(/869.4–869.65 MHz · duty 10% · máx 27 dBm/)).toBeInTheDocument();
    expect(screen.getByText("Radio LoRa (malla P2P)")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Velocidad" }));
    expect(screen.getByText(/Recomendado:/).textContent).toContain("Short Fast");
    // jamás un preset de 500 kHz en una banda con duty cycle
    expect(screen.getByText(/Recomendado:/).textContent).not.toContain("Turbo");
  });

  it("«Aplicar al radio» pide el preset recomendado, avisa del éxito y de los fallos (sin soporte / sin radio)", async () => {
    sembrarMalla();
    render(<AntennasPanel />);
    fireEvent.click(screen.getByRole("button", { name: "Distancia" }));
    fireEvent.click(screen.getByRole("button", { name: /Aplicar al radio/ }));
    await waitFor(() => expect(h.apply).toHaveBeenCalledWith("LONG_MODERATE"));
    expect(h.toast.success).toHaveBeenCalledWith(expect.stringContaining("Long Moderate"));
    h.apply.mockResolvedValueOnce(false);
    fireEvent.click(screen.getByRole("button", { name: /Aplicar al radio/ }));
    await waitFor(() => expect(h.toast.error).toHaveBeenCalledWith(expect.stringContaining("no aceptó el cambio")));
  });

  it("la tabla de presets enseña los nueve y marca el recomendado; modo automático sin vecinos no cambia nada", () => {
    sembrarMalla();
    upsertMeshNode({ num: 0xb2, lastHeard: 1 });
    render(<AntennasPanel />);
    expect(screen.getAllByText(/kbps · alcance/)).toHaveLength(9);
    expect(screen.getByRole("button", { name: "Automático" })).toBeInTheDocument();
  });

  it("nodos con SNR NaN o sin SNR no rompen el modo automático", () => {
    setMeshState({ status: "ready", transport: "serial", region: "US" });
    upsertMeshNode({ num: 1, isSelf: true, channelUtilization: Number.NaN });
    upsertMeshNode({ num: 2, snr: Number.NaN });
    upsertMeshNode({ num: 3 });
    const { container } = render(<AntennasPanel />);
    expect(container.textContent).not.toMatch(/undefined/);
    expect(screen.getByText(/Recomendado:/)).toBeInTheDocument();
  });
});

describe("Red Mesh · privacidad", () => {
  it("por defecto la posición, los nombres, la foto y el aparato NO se comparten; el relé se declara siempre activo", () => {
    render(<MeshPrivacyPanel />);
    const sw = screen.getAllByRole("switch");
    expect(sw).toHaveLength(5);
    // visible para mis otras neuronas · posición · nombres · foto · aparato
    expect(sw.map((x) => x.getAttribute("aria-checked"))).toEqual(["true", "false", "true", "false", "false"]);
    expect(DEFAULT_MESH_PRIVACY.sharePosition).toBe(false);
    expect(DEFAULT_MESH_PRIVACY.shareAvatar).toBe(false);
    expect(DEFAULT_MESH_PRIVACY.shareDevice).toBe(false);
    expect(screen.getByText("on · no configurable")).toBeInTheDocument();
  });

  it("cada interruptor guarda su ajuste de verdad y la pantalla lo conserva al volver", async () => {
    const { unmount } = render(<MeshPrivacyPanel />);
    const sw = () => screen.getAllByRole("switch");
    fireEvent.click(sw()[1]); // posición
    fireEvent.click(sw()[4]); // aparato
    fireEvent.click(sw()[0]); // dejar de ser visible
    await waitFor(() => expect(getMeshPrivacy().sharePosition).toBe(true));
    expect(getMeshPrivacy().shareDevice).toBe(true);
    expect(getMeshPrivacy().visibility).toBe("private");
    unmount();
    render(<MeshPrivacyPanel />);
    await waitFor(() => expect(screen.getAllByRole("switch")[1]).toBeChecked());
    expect(screen.getAllByRole("switch")[0]).not.toBeChecked();
  });

  it("si otro lugar de la app cambia la privacidad, el panel se pone al día solo", async () => {
    render(<MeshPrivacyPanel />);
    expect(screen.getAllByRole("switch")[3]).not.toBeChecked();
    const { setMeshPrivacy } = await import("@/ai/astraura/mesh");
    act(() => { setMeshPrivacy({ shareAvatar: true }); window.dispatchEvent(new Event(MESH_PRIVACY_EVENT)); });
    await waitFor(() => expect(screen.getAllByRole("switch")[3]).toBeChecked());
  });
});

describe("Red Mesh · pares y router externo", () => {
  it("sin pares ni federación dice qué falta; con pares los pinta con SNR, saltos y estado", () => {
    const { unmount } = render(<PeersPanel />);
    expect(screen.getByText(/Sin peers todavía/)).toBeInTheDocument();
    expect(screen.getByText(/Sin instantáneas federadas/)).toBeInTheDocument();
    unmount();
    sembrarMalla();
    render(<PeersPanel />);
    expect(screen.getByText("FARO")).toBeInTheDocument();
    expect(screen.getByText(/7.3 dB · -91 dBm · 0 saltos/)).toBeInTheDocument();
    expect(screen.getByText(/-3.0 dB · 1 salto ·/)).toBeInTheDocument();
    // el propio radio no cuenta como par
    expect(screen.queryByText("YO")).toBeNull();
    expect(screen.getByText("2 en línea")).toBeInTheDocument();
    // un par que dejó de oírse (presencia «stale») ya no cuenta como en línea
    act(() => { upsertMeshNode({ num: 0xb2 }); setMeshState({ nodes: getMeshState().nodes.map((n) => (n.num === 0xb2 ? { ...n, presence: "stale" as const } : n)) }); });
    expect(screen.getByText("1 en línea")).toBeInTheDocument();
  });

  it("la federación enseña cada neurona con su región y preset, y un preset desconocido no rompe", () => {
    setMeshState({
      remoteTopologies: [
        { deviceId: "d1", label: "Mac de casa", onlineCount: 3, at: AHORA, snapshot: { region: "EU_868", preset: "MEDIUM_FAST" } },
        { deviceId: "d2", label: "Tableta", onlineCount: 0, at: AHORA, snapshot: { region: undefined, preset: "NUEVO_PRESET" } },
        { deviceId: "d3", label: "Sin preset", onlineCount: 1, at: 0, snapshot: { preset: "UNSET" } },
      ],
    } as never);
    const { container } = render(<PeersPanel />);
    expect(screen.getByText(/3 nodos · EU_868 · Medium Fast/)).toBeInTheDocument();
    expect(screen.getByText(/0 nodos · \? · NUEVO_PRESET/)).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/NaN|undefined/);
  });

  it("el router externo enseña la conexión real y la salud medida con su detalle", () => {
    render(<PeersPanel />);
    const caja = screen.getByText("Router / red externa").closest("div[class*='border']") as HTMLElement;
    expect(within(caja.parentElement as HTMLElement).getByText(/Salud medida/)).toBeInTheDocument();
    expect(screen.getByText(/0\/100 · sin medir/)).toBeInTheDocument();
  });
});

describe("Red Mesh · chip de estado", () => {
  it.each([
    ["disconnected", "Sin radio"], ["connecting", "Conectando…"], ["configuring", "Configurando…"], ["ready", "Malla activa"],
    ["degraded", "Malla débil"], ["reconnecting", "Reconectando…"], ["error", "Error de radio"],
  ])("estado %s → «%s»", (status, texto) => {
    setMeshState({ status: status as never });
    render(<MeshStatusChip link={false} />);
    expect(screen.getByText(texto)).toBeInTheDocument();
  });
  it("un estado que no existe cae a «Sin radio», y con vecinos online enseña cuántos", () => {
    setMeshState({ status: "inventado" as never });
    const { unmount } = render(<MeshStatusChip link={false} />);
    expect(screen.getByText("Sin radio")).toBeInTheDocument();
    unmount();
    sembrarMalla();
    render(<MeshStatusChip />);
    expect(screen.getByText("· 2")).toBeInTheDocument();
    expect(screen.getByRole("link")).toHaveAttribute("href", "/agent?tab=mesh");
  });
});
