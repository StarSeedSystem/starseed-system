// @vitest-environment jsdom
/**
 * ConnectionsCenter — las pestañas «Conexiones», «Señales» e «Internet» del hub
 * (popover de la barra superior y Centro de Control) deben enseñar CADA UNA lo
 * suyo. Antes las tres montaban el mismo SignalsCenter y pulsar una no cambiaba
 * nada (SEN1130T). Aquí se sustituyen los paneles pesados por dobles con su
 * propia marca y se comprueba el cambio real de contenido.
 */
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/ai/astraura/mesh", () => ({
  useMeshState: () => ({
    status: "idle",
    nodes: [],
    wifiHealth: { score: 0 },
    meshHealth: { detail: "" },
  }),
  startMeshSubsystem: () => undefined,
  subscribeConnectivity: () => () => undefined,
  getConnectivitySettings: () => ({
    defaultRadio: "serial",
    dualMode: false,
    preferred: "auto",
    daemonUrl: "",
  }),
  setConnectivitySettings: (patch: Record<string, unknown>) => patch,
  externalLink: () => ({ availability: "off", label: "", detail: "" }),
  bluetoothLink: () => ({ availability: "off", detail: "" }),
  serialLink: async () => ({ availability: "off", detail: "" }),
  connectMesh: async () => undefined,
  disconnectMesh: async () => undefined,
  DEFAULT_CONNECTIVITY: {
    defaultRadio: "serial",
    dualMode: false,
    preferred: "auto",
    daemonUrl: "",
  },
}));

vi.mock("@/components/mesh/signals-center", () => ({
  SignalsCenter: () => <div data-testid="contenido-senales">Antenas y señales de este aparato</div>,
}));
vi.mock("@/components/network/malla-neuronas-panel", () => ({
  MallaNeuronasPanel: () => <div data-testid="contenido-conexiones">Enlaces con otras neuronas</div>,
}));
vi.mock("@/components/mesh/mapa-senales/internet/seccion-internet", () => ({
  SeccionInternet: () => <div data-testid="contenido-internet">Internet y su reparto por la malla</div>,
}));
vi.mock("@/components/connectivity/canales-telegram", () => ({
  CanalesTelegram: () => <div data-testid="contenido-canales">Canales</div>,
}));
vi.mock("@/components/connectivity/panel-malla-universal", () => ({
  PanelMallaUniversal: () => <div data-testid="contenido-malla">Protocolos de malla</div>,
}));
vi.mock("@/components/network/vincular-sin-internet", () => ({
  VincularSinInternet: () => <div data-testid="contenido-vincular">Vincular sin internet</div>,
}));
vi.mock("@/components/connectivity/tarjeta-telefono-computador", () => ({
  TarjetaTelefonoComputador: () => <div data-testid="contenido-telefono">Tu teléfono en el computador</div>,
}));
vi.mock("@/components/dashboard/widgets/internet-radar-widget", () => ({
  InternetRadarWidget: () => <div data-testid="radar-internet" />,
}));
vi.mock("@/components/mesh/red-mesh-center", () => ({
  RedMeshCenter: () => <div data-testid="red-mesh-center" />,
}));
vi.mock("@/components/connectivity/connectivity-config-panel", () => ({
  ConnectivityConfigPanel: () => <div data-testid="config-conectividad" />,
}));

import { ConnectionsCenter } from "@/components/connectivity/connections-center";

function pestana(nombre: string): HTMLElement {
  return screen.getByRole("tab", { name: new RegExp(nombre, "i") });
}

describe("ConnectionsCenter · cada pestaña enseña lo suyo", () => {
  afterEach(cleanup);

  it("Conexiones, Señales e Internet cambian el contenido al pulsarlas", async () => {
    render(<ConnectionsCenter />);

    expect(await screen.findByTestId("contenido-conexiones")).toBeTruthy();
    expect(await screen.findByTestId("contenido-telefono")).toBeTruthy();
    expect(screen.queryByTestId("contenido-senales")).toBeNull();
    expect(screen.queryByTestId("contenido-internet")).toBeNull();

    fireEvent.click(pestana("Señales"));
    expect(await screen.findByTestId("contenido-senales")).toBeTruthy();
    expect(screen.queryByTestId("contenido-conexiones")).toBeNull();
    expect(screen.queryByTestId("contenido-internet")).toBeNull();

    fireEvent.click(pestana("Internet"));
    expect(await screen.findByTestId("contenido-internet")).toBeTruthy();
    expect(screen.queryByTestId("contenido-conexiones")).toBeNull();
    expect(screen.queryByTestId("contenido-senales")).toBeNull();

    fireEvent.click(pestana("Conexiones"));
    expect(await screen.findByTestId("contenido-conexiones")).toBeTruthy();
    expect(screen.queryByTestId("contenido-internet")).toBeNull();
  });

  it("marca aria-selected solo en la pestaña activa", () => {
    render(<ConnectionsCenter />);

    fireEvent.click(pestana("Señales"));
    expect(pestana("Señales").getAttribute("aria-selected")).toBe("true");
    expect(pestana("Conexiones").getAttribute("aria-selected")).toBe("false");
    expect(pestana("Internet").getAttribute("aria-selected")).toBe("false");
  });
});
