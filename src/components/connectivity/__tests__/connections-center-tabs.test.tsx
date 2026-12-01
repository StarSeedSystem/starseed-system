"use client";

/**
 * SEN1130T — las pestañas de la ventana de Señales (barra superior) deben
 * enseñar cada una su propio contenido. Antes las tres montaban el mismo
 * SignalsCenter y pulsar no cambiaba nada.
 */

import "@testing-library/jest-dom/vitest";
import { fireEvent, render as renderCrudo, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AppearanceProvider } from "@/context/appearance-context";
import { ConnectionsCenter } from "../connections-center";

const render = (ui: React.ReactElement) => renderCrudo(<AppearanceProvider>{ui}</AppearanceProvider>);

vi.mock("@/components/network/malla-neuronas-panel", () => ({
  MallaNeuronasPanel: () => <div>Enlaces con otras neuronas</div>,
}));

vi.mock("@/components/mesh/signals-center", () => ({
  SignalsCenter: () => <div>Antenas y señales de este aparato</div>,
}));

vi.mock("@/components/mesh/mapa-senales/internet/seccion-internet", () => ({
  SeccionInternet: () => <div>Internet compartido por la malla</div>,
}));

vi.mock("@/components/dashboard/widgets/internet-radar-widget", () => ({
  InternetRadarWidget: () => <div>Radar de internet</div>,
}));

vi.mock("@/components/connectivity/connectivity-config-panel", () => ({
  ConnectivityConfigPanel: () => <div>Configuración de internet</div>,
}));

vi.mock("@/components/connectivity/canales-telegram", () => ({
  CanalesTelegram: () => <div>Canales de Telegram</div>,
}));

vi.mock("@/ai/astraura/mesh", () => ({
  bluetoothLink: () => null,
  connectMesh: vi.fn(),
  disconnectMesh: vi.fn(),
  serialLink: async () => null,
  externalLink: () => null,
  getConnectivitySettings: () => ({ defaultRadio: "serial", daemonUrl: "", dualMode: false, preferred: "auto" }),
  setConnectivitySettings: vi.fn(),
  startMeshSubsystem: vi.fn(),
  subscribeConnectivity: () => () => {},
  useMeshState: () => ({ status: "off", nodes: [], wifiHealth: { score: 0 }, meshHealth: { detail: "" }, transport: "serial", region: "" }),
  DEFAULT_CONNECTIVITY: { defaultRadio: "serial", daemonUrl: "", dualMode: false, preferred: "auto" },
}));

describe("ConnectionsCenter · pestañas de la ventana de Señales", () => {
  it("cada pestaña enseña su propio contenido al pulsarla", () => {
    render(<ConnectionsCenter compact />);

    expect(screen.getByText("Enlaces con otras neuronas")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: /Señales/ }));
    expect(screen.getByText("Antenas y señales de este aparato")).toBeInTheDocument();
    expect(screen.queryByText("Enlaces con otras neuronas")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: /Internet/ }));
    expect(screen.getByText("Internet compartido por la malla")).toBeInTheDocument();
    expect(screen.queryByText("Antenas y señales de este aparato")).not.toBeInTheDocument();
  });
});
