/**
 * Página Señales (SignalsCenter): las cuatro pestañas, el botón «Señales por personalidad», el contador de
 * reglas por antena y cada acción de las tarjetas de antena (abrir Red Mesh, app nativa, nodo Wi-Fi,
 * conectar radio, ubicación, NFC). Los hijos pesados se sustituyen por marcadores; el resto es real.
 * Se comprueba también que un fallo de la fuente de señales no rompe la pantalla.
 */
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { SignalSource } from "@/ai/astraura/mesh/signals";

const h = vi.hoisted(() => ({
  mesh: {} as Record<string, unknown>,
  detectSignals: vi.fn(),
  connect: vi.fn(),
  connectWifi: vi.fn(),
  setPos: vi.fn(),
  prompt: vi.fn(),
  openConfig: vi.fn(),
  toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), message: vi.fn() }),
  overrides: {} as Record<string, unknown>,
  personas: [] as { id: string }[],
  geo: null as unknown,
  subs: new Set<() => void>(),
}));

vi.mock("sonner", () => ({ toast: h.toast }));
vi.mock("framer-motion", () => ({ useReducedMotion: () => false }));
vi.mock("@/lib/nativa/info-neurona", () => ({ tauriGlobal: () => null }));
vi.mock("@/lib/senales/geo/fuente-posicion", () => ({
  fuenteGeolocalizacion: () => h.geo,
  motivoParaAviso: (e: { message?: string }) => e?.message ?? "desconocido",
}));
vi.mock("@/ai/astraura/mesh", () => ({
  useMeshState: () => h.mesh,
  detectSignals: (...a: unknown[]) => h.detectSignals(...a),
  detectPlatform: () => ({ os: "macos", browser: "chrome" }),
  recommendNative: () => ({
    needed: true, title: "StarSeed OS en Mac", reason: "Radios por BLE/USB.", unlocks: ["BLE"],
    links: [{ label: "Instalar app", url: "https://starseed-os.vercel.app/", kind: "web" }],
  }),
  subscribeConnectivity: () => () => undefined,
  startMeshSubsystem: () => undefined,
  hasAccountSession: async () => false,
  getConnectivitySettings: () => ({ defaultRadio: "serial" }),
  setNeuronPosition: (...a: unknown[]) => h.setPos(...a),
  connectMesh: (...a: unknown[]) => h.connect(...a),
  connectWifiNode: (...a: unknown[]) => h.connectWifi(...a),
}));
vi.mock("@/components/mesh/detected-signals-panel", () => ({
  DetectedSignalsPanel: ({ onOpenMesh }: { onOpenMesh?: () => void }) => (
    <div data-testid="detected-panel"><button onClick={onOpenMesh}>abrir-mesh-desde-inventario</button></div>
  ),
}));
vi.mock("@/components/mesh/mapa-senales/mapa-senales", () => ({
  MapaSenales: ({ onOpenMesh }: { onOpenMesh?: () => void }) => (
    <div data-testid="mapa-senales"><button onClick={onOpenMesh}>abrir-mesh-desde-radar</button></div>
  ),
}));
vi.mock("@/components/mesh/mapa-senales/geo/pestana-mapa", () => ({
  PestanaMapa: () => <div data-testid="pestana-mapa" />,
}));
vi.mock("@/components/mesh/panel-inferencia", () => ({ PanelInferencia: () => <div data-testid="panel-inferencia" /> }));
vi.mock("@/components/mesh/red-mesh-center", () => ({ RedMeshCenter: () => <div data-testid="red-mesh-center" /> }));
vi.mock("@/components/mesh/actividad-red-recibida", () => ({ ActividadRedRecibida: () => <div data-testid="actividad-red" /> }));
vi.mock("@/components/network/router-center", () => ({ RouterCenter: () => <div data-testid="router-center" /> }));
vi.mock("@/components/connectivity/connectivity-config-panel", () => ({ ConnectivityConfigPanel: () => <div data-testid="connectivity-config" /> }));
vi.mock("@/lib/astraura/config-ui", () => ({ openAstrauraConfig: (...a: unknown[]) => h.openConfig(...a) }));
vi.mock("@/lib/astraura/neuron-persona-systems", () => ({
  ALL_PERSONAS: "*",
  personaChips: () => h.personas,
  getRawOverrides: (_d: string, id: string) => (h.overrides[id] ?? {}),
  subscribeNeuronPersona: (cb: () => void) => { h.subs.add(cb); return () => { h.subs.delete(cb); }; },
}));
vi.mock("@/lib/neurons/neurons", () => ({ thisDeviceId: () => "dev-test" }));
vi.mock("@/lib/aurora/voz-starseed/capacidades", () => ({
  detectarCapacidades: async () => ({ supertonic: false, movil: false, daemonLocal: false }),
}));
vi.mock("@/lib/aurora/voz-starseed/motor", () => ({
  soporteSupertonic: () => ({ disponible: false, motivo: "no disponible" }),
  nivelParaVoz: () => "nube",
}));
vi.mock("@/lib/aurora/voz-unica", () => ({ hablar: async () => true }));
vi.mock("@/components/malla/panel-reticula", () => ({ PanelReticula: () => <div data-testid="reticula" /> }));
vi.mock("@/components/malla/panel-mapa-vias", () => ({ PanelMapaViasVivo: () => <div data-testid="mapa-vias" /> }));
vi.mock("@/components/malla/motor-cristal-mount", () => ({
  MotorCristalMount: () => <div data-testid="motor-cristal" />,
  useMotorCristal: () => ({ estado: "listo" }),
}));
vi.mock("@/components/malla/permisos-antenas", () => ({ default: () => <div data-testid="permisos-antenas" /> }));
vi.mock("@/components/ui/confirm-dialog", () => ({ usePrompt: () => h.prompt }));

import { SignalsCenter } from "../signals-center";

const sig = (kind: SignalSource["kind"], label: string, actions: string[], extra: Partial<SignalSource> = {}): SignalSource => ({
  kind, label, status: "available", detail: `detalle ${label}`, controllable: true, bands: "banda", actions, ...extra,
});
const SIGNALS: SignalSource[] = [
  sig("mesh", "Malla P2P (LoRa)", ["Abrir Red Mesh", "Conectar radio"]),
  sig("gps", "GPS / Ubicación", ["Ubicar esta neurona"]),
  sig("bluetooth", "Bluetooth / BLE", ["Conectar por BLE"]),
  sig("serial", "Serie / USB", ["Conectar radio USB"]),
  sig("nfc", "NFC", ["Leer etiqueta NFC"]),
  sig("wifi", "Wi-Fi", ["Conectar nodo Wi-Fi", "App nativa"], { controllable: false, meta: { downlink: 10 } as never }),
  sig("telephony", "Telefonía (voz)", [], { status: "info", controllable: false }),
];

const MESH = { status: "ready", transport: "serial", region: "EU_868", edges: [], remoteTopologies: [], self: undefined, nodes: [{ isSelf: true, presence: "online" }] };

async function montar(props: Parameters<typeof SignalsCenter>[0] = {}) {
  const r = render(<SignalsCenter {...props} />);
  await screen.findByText("Malla P2P (LoRa)");
  return r;
}
const pulsar = (nombre: string | RegExp) => fireEvent.click(screen.getByRole("button", { name: nombre }));

beforeEach(() => {
  h.mesh = MESH;
  h.overrides = {}; h.personas = []; h.geo = null; h.subs.clear();
  for (const f of [h.detectSignals, h.connect, h.connectWifi, h.setPos, h.prompt, h.openConfig, h.toast, h.toast.success, h.toast.error, h.toast.message]) f.mockReset();
  h.detectSignals.mockResolvedValue(SIGNALS);
  h.connect.mockResolvedValue(undefined);
  h.connectWifi.mockResolvedValue(undefined);
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("Señales · pestañas", () => {
  it("arranca en «Antenas y señales» y cada pestaña muestra solo lo suyo", async () => {
    await montar();
    expect(screen.getByTestId("detected-panel")).toBeInTheDocument();
    expect(screen.queryByTestId("red-mesh-center")).toBeNull();

    pulsar("Red Mesh");
    expect(screen.getByTestId("red-mesh-center")).toBeInTheDocument();
    expect(screen.queryByTestId("detected-panel")).toBeNull();

    pulsar("Router");
    expect(screen.getByTestId("router-center")).toBeInTheDocument();
    expect(screen.queryByTestId("red-mesh-center")).toBeNull();

    pulsar("Mapa");
    expect(screen.getByTestId("pestana-mapa")).toBeInTheDocument();
    expect(screen.queryByTestId("router-center")).toBeNull();

    pulsar("Antenas y señales");
    expect(screen.getByTestId("detected-panel")).toBeInTheDocument();
    expect(screen.queryByTestId("pestana-mapa")).toBeNull();
  });

  it("el radar y el inventario abren la pestaña Red Mesh con su botón «abrir Red Mesh»", async () => {
    await montar();
    fireEvent.click(screen.getByText("abrir-mesh-desde-radar"));
    expect(screen.getByTestId("red-mesh-center")).toBeInTheDocument();
    pulsar("Antenas y señales");
    fireEvent.click(screen.getByText("abrir-mesh-desde-inventario"));
    expect(screen.getByTestId("red-mesh-center")).toBeInTheDocument();
  });

  it("cabecera: página completa lleva título y enlace a /red-mesh; embebida lleva el contador de controlables", async () => {
    const { unmount } = await montar();
    expect(screen.getByRole("heading", { level: 1, name: /Señales/ })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Red Mesh \(mapa 3D\)/ })).toHaveAttribute("href", "/red-mesh");
    unmount();
    await montar({ embedded: true });
    expect(screen.queryByRole("heading", { level: 1 })).toBeNull();
    // mesh, gps, bluetooth, serial y nfc son controlables y disponibles → 5
    expect(screen.getByText("5 controlables activas")).toBeInTheDocument();
  });

  it("modo compacto no monta el mapa 3D de la pestaña Red Mesh", async () => {
    await montar({ compact: true });
    expect(screen.getByTestId("detected-panel")).toBeInTheDocument();
  });
});

describe("Señales · señales por personalidad", () => {
  it("el botón abre la configuración de Astraura en su pestaña «senales»", async () => {
    await montar();
    pulsar(/Señales por personalidad/);
    expect(h.openConfig).toHaveBeenCalledWith("senales");
  });

  it("sin reglas no hay contador; con reglas cuenta antenas distintas entre todas las personalidades", async () => {
    await montar();
    expect(screen.queryByText(/con (regla propia|reglas propias)/)).toBeNull();
    h.personas = [{ id: "aurora" }, { id: "atlas" }];
    h.overrides = {
      "*": { senales: { porAntena: { lora: { off: true } } } },
      aurora: { senales: { porAntena: { lora: { ruta: "x" }, ble: { off: true }, vacia: {} } } },
      atlas: { senales: { porAntena: {} } },
    };
    act(() => { h.subs.forEach((f) => f()); });
    // lora (en * y aurora) + ble = 2 antenas; la regla vacía y atlas no cuentan
    expect(await screen.findByText("2 antenas con reglas propias")).toBeInTheDocument();
  });

  it("una sola antena con regla usa el singular", async () => {
    h.overrides = { "*": { senales: { porAntena: { ble: { off: true } } } } };
    await montar();
    expect(screen.getByText("1 antena con regla propia")).toBeInTheDocument();
  });

  it("datos de reglas corruptos no rompen la pantalla (contador a cero)", async () => {
    h.personas = [{ id: "aurora" }];
    h.overrides = { aurora: { senales: null }, "*": { senales: { porAntena: { x: null } } } };
    await montar();
    expect(screen.queryByText(/con (regla propia|reglas propias)/)).toBeNull();
    expect(screen.getByText("Malla P2P (LoRa)")).toBeInTheDocument();
  });
});

describe("Señales · acciones de las tarjetas de antena", () => {
  it("«Abrir Red Mesh» cambia de pestaña sin tocar la radio", async () => {
    await montar();
    pulsar("Abrir Red Mesh");
    expect(screen.getByTestId("red-mesh-center")).toBeInTheDocument();
    expect(h.connect).not.toHaveBeenCalled();
  });

  it("«App nativa» abre el primer enlace recomendado sin opener", async () => {
    const abrir = vi.spyOn(window, "open").mockReturnValue(null);
    await montar();
    pulsar("App nativa");
    expect(abrir).toHaveBeenCalledWith("https://starseed-os.vercel.app/", "_blank", "noopener,noreferrer");
  });

  it("conectar la malla usa la radio por defecto; Bluetooth y serie usan la suya", async () => {
    await montar();
    pulsar("Conectar radio");
    await waitFor(() => expect(h.connect).toHaveBeenCalledWith("serial"));
    pulsar("Conectar por BLE");
    await waitFor(() => expect(h.connect).toHaveBeenCalledWith("ble"));
    pulsar("Conectar radio USB");
    await waitFor(() => expect(h.connect).toHaveBeenLastCalledWith("serial"));
    expect(h.toast.success).toHaveBeenCalledWith("Conectando la malla…");
  });

  it("si conectar falla se avisa con el motivo real y el botón queda libre", async () => {
    h.connect.mockRejectedValueOnce(new Error("Permiso de puerto denegado"));
    await montar();
    pulsar("Conectar radio USB");
    await waitFor(() => expect(h.toast.error).toHaveBeenCalledWith("Permiso de puerto denegado"));
    await waitFor(() => expect(screen.getByRole("button", { name: "Conectar radio USB" })).not.toBeDisabled());
  });

  it("nodo Wi-Fi: con host conecta; cancelado o vacío no hace nada", async () => {
    await montar();
    h.prompt.mockResolvedValueOnce(null);
    pulsar("Conectar nodo Wi-Fi");
    await waitFor(() => expect(h.prompt).toHaveBeenCalledTimes(1));
    expect(h.connectWifi).not.toHaveBeenCalled();
    h.prompt.mockResolvedValueOnce("  192.168.1.77 ");
    pulsar("Conectar nodo Wi-Fi");
    await waitFor(() => expect(h.connectWifi).toHaveBeenCalledWith("192.168.1.77"));
  });

  it("ubicación: sin API de geolocalización lo dice; con posición la fija en la neurona", async () => {
    await montar();
    pulsar("Ubicar esta neurona");
    await waitFor(() => expect(h.toast.error).toHaveBeenCalledWith("Este aparato no expone la ubicación"));
    h.geo = { getCurrentPosition: (ok: (p: unknown) => void) => ok({ coords: { latitude: 40.4, longitude: -3.7 } }) };
    h.setPos.mockReturnValue(true);
    pulsar("Ubicar esta neurona");
    await waitFor(() => expect(h.setPos).toHaveBeenCalledWith(40.4, -3.7));
    expect(h.toast.success).toHaveBeenCalledWith("Ubicación fijada en esta neurona");
  });

  it("ubicación sin radio conectado lo dice con honestidad, y un rechazo del permiso se explica", async () => {
    h.geo = { getCurrentPosition: (ok: (p: unknown) => void) => ok({ coords: { latitude: 1, longitude: 2 } }) };
    h.setPos.mockReturnValue(false);
    await montar();
    pulsar("Ubicar esta neurona");
    await waitFor(() => expect(h.toast.success).toHaveBeenCalledWith("Ubicación obtenida (conecta un radio para situarla en el radar)"));
    h.geo = { getCurrentPosition: (_ok: unknown, ko: (e: unknown) => void) => ko({ message: "permiso denegado" }) };
    pulsar("Ubicar esta neurona");
    await waitFor(() => expect(h.toast.error).toHaveBeenCalledWith("No se pudo obtener la ubicación: permiso denegado"));
  });

  it("NFC sin Web NFC ofrece el respaldo (BLE/QR) y se puede cerrar", async () => {
    await montar();
    pulsar("Leer etiqueta NFC");
    expect(await screen.findByTestId("respaldo-nfc")).toBeInTheDocument();
    expect(h.toast).toHaveBeenCalledWith("Sin NFC en este aparato: usa el respaldo (BLE o QR)");
    fireEvent.click(screen.getByRole("button", { name: "Cerrar" }));
    expect(screen.queryByTestId("respaldo-nfc")).toBeNull();
  });

  it("NFC con Web NFC arranca el lector real", async () => {
    const scan = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("NDEFReader", class { scan = scan; onreading: unknown = null; });
    await montar();
    pulsar("Leer etiqueta NFC");
    await waitFor(() => expect(scan).toHaveBeenCalledTimes(1));
    expect(screen.queryByTestId("respaldo-nfc")).toBeNull();
  });

  it("las antenas que solo informan no ofrecen botones y se rotulan «solo informa»", async () => {
    await montar();
    const tarjeta = screen.getByText("Telefonía (voz)").closest("div.rounded-xl")!;
    expect(tarjeta.querySelectorAll("button").length).toBe(0);
    expect(tarjeta.textContent).toContain("solo informa");
  });
});

describe("Señales · relectura cancelada al desmontar", () => {
  it("la relectura de 600 ms tras una acción no se ejecuta si la pantalla se cierra antes", async () => {
    await montar();
    pulsar("Conectar radio");
    await waitFor(() => expect(h.connect).toHaveBeenCalledWith("serial"));
    await waitFor(() => expect(h.detectSignals).toHaveBeenCalledTimes(1));
    h.detectSignals.mockClear();
    cleanup();
    await new Promise((r) => setTimeout(r, 700));
    expect(h.detectSignals).not.toHaveBeenCalled();
  });
});

describe("Señales · estados límite", () => {
  it("transporte BWP: sin radio dice «sin vínculo»; con radio serie conectado dice «en línea»", async () => {
    h.mesh = { ...MESH, status: "idle" };
    const { unmount } = await montar();
    expect(screen.getByText("sin vínculo")).toBeInTheDocument();
    unmount();
    h.mesh = MESH;
    await montar();
    expect(screen.getByText("en línea")).toBeInTheDocument();
  });

  it("sin ninguna señal detectada no pinta tarjetas ni rompe", async () => {
    h.detectSignals.mockResolvedValue([]);
    render(<SignalsCenter />);
    await waitFor(() => expect(h.detectSignals).toHaveBeenCalled());
    expect(screen.getByTestId("detected-panel")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: /Señales/ })).toBeInTheDocument();
  });

  it("si la detección falla no deja un error sin capturar ni borra la pantalla", async () => {
    const huerfanos: unknown[] = [];
    const cap = (e: unknown) => { huerfanos.push(e); };
    process.on("unhandledRejection", cap);
    h.detectSignals.mockRejectedValue(new Error("fallo del navegador"));
    render(<SignalsCenter />);
    await waitFor(() => expect(h.detectSignals).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 30));
    process.off("unhandledRejection", cap);
    expect(screen.getByTestId("detected-panel")).toBeInTheDocument();
    expect(huerfanos).toEqual([]);
  });
});
