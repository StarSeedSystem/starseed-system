/**
 * SEN1220R · el radar 2D de Señales: por defecto (no el 3D), sin el aviso del lienzo 3D, una marca y una entrada por
 * aparato, cada marca donde la pone `posiciones-radar`, sin encimarse, y lo desconectado hace más de un día oculto con
 * un control para verlo.
 */
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { DetectedSignal } from "@/ai/astraura/mesh/signals";
import { AHORA, aparato, fila, senal } from "@/lib/senales/__fixtures__/vivo";
import { agruparPorAparato } from "@/lib/network/agrupar-por-aparato";
import { colocarAparatos, LIENZO_POR_DEFECTO } from "@/lib/malla/senales/agrupar-aparatos";
import { solapes } from "@/lib/malla/senales/posiciones-radar";

const h = vi.hoisted(() => ({
  senales: [] as unknown[],
  filas: [] as unknown[],
  presencia: { conectado: true, medios: [] as unknown[] },
  mesh: {} as Record<string, unknown>,
  ble: { support: "scan", adapter: true, scanning: false, detections: [], detail: "ok" } as Record<string, unknown>,
}));

vi.mock("next/dynamic", () => ({
  default: () => function EscenaFalsa() {
    return <div data-testid="escena" />;
  },
}));
vi.mock("framer-motion", () => ({ useReducedMotion: () => false }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), message: vi.fn(), success: vi.fn() } }));
vi.mock("@/lib/senales/webgl", () => ({ webglDisponible: () => true, olvidarWebgl: () => undefined }));
vi.mock("@/ai/astraura/mesh", () => ({
  useMeshState: () => h.mesh,
  detectSignals: async () => [],
  subscribeConnectivity: () => () => undefined,
}));
vi.mock("@/ai/astraura/mesh/signals", async (orig) => ({
  ...(await orig<typeof import("@/ai/astraura/mesh/signals")>()),
  startBleScan: vi.fn(async () => ({ scanning: true, detections: [], detail: "" })),
  stopBleScan: vi.fn(),
}));
vi.mock("../../use-detected-signals", () => ({
  useDetectedSignals: () => ({ signals: h.senales, ble: h.ble, loadingNeurons: false, unavailable: [], refresh: vi.fn() }),
  ordenarSenalesPorCalidad: (s: DetectedSignal[]) => [...s].sort((a, b) => (b.quality ?? -1) - (a.quality ?? -1) || a.id.localeCompare(b.id)),
}));
vi.mock("@/lib/network/malla-neuronas", () => ({
  useMallaNeuronasEstado: () => ({ misDispositivos: h.filas, cercanas: [], loading: false }),
}));
vi.mock("@/lib/neurons/presencia", () => ({ usePresenciaNeuronas: () => h.presencia }));
vi.mock("@/lib/malla/registro-enlaces-locales", () => ({ useEnlacesLocales: () => [] }));
vi.mock("@/lib/neurons/medio", () => ({ describirMedio: () => ({ id: "m-yo", tipo: "navegador", etiqueta: "Chrome · localhost" }) }));
vi.mock("@/lib/neurons/senales-medio", async () => {
  const f = await import("@/lib/senales/__fixtures__/vivo");
  return { medirSenales: async () => f.SENALES_MEDIO };
});
vi.mock("@/lib/consumo/usuario", () => ({ uidActual: async () => "uid-yo" }));
vi.mock("../../signal-detail", () => ({
  SignalDetailCard: ({ signal }: { signal: DetectedSignal }) => <div data-testid="ficha">{`Ficha de ${signal.label}`}</div>,
}));

import { MapaSenales } from "../mapa-senales";
import { RadarAparatos2D } from "../radar-aparatos-2d";

const H = 3_600_000;
const SECTOR = { angleRad: 0, radiusFrac: 0.5, accuracyFrac: 0.3, mode: "sector" as const, distanceM: null, accuracyM: null, detail: "" };
const MISMA_MAC = ["n-mac", "n-mac-chrome"];
const PROPIA = { via: "neuron-registry" as const, ownAccount: true, capabilities: ["ofrece: cómputo, sincronización"] };

/** Lo que vería la tableta: la Mac por dos filas del registro (misma huella), Maggabox por red, un BLE cercano y un nodo LoRa viejo. */
function escena(): DetectedSignal[] {
  return [
    aparato("n-mac", {
      label: "MaggaBook", quality: 1, lastHeard: AHORA - 20_000,
      starseed: { ...PROPIA, sourceId: "n-mac", name: "MaggaBook", platform: "macOS", online: true, syncDeviceId: "sync-mac", mismoAparato: MISMA_MAC },
      actions: [{ id: "sync-now", label: "Sincronizar ahora", enabled: true }],
    }),
    aparato("n-mac-chrome", {
      label: "MaggaBook", quality: 0.2, lastHeard: AHORA - 28 * H,
      starseed: { ...PROPIA, sourceId: "n-mac-chrome", name: "MaggaBook", platform: "macOS", online: false, syncDeviceId: "sync-mac-chrome", mismoAparato: MISMA_MAC },
    }),
    aparato("n-box", {
      label: "Maggabox", quality: 0.8, lastHeard: AHORA - 60_000,
      starseed: { ...PROPIA, sourceId: "n-box", name: "Maggabox", platform: "linux", online: true, syncDeviceId: "sync-box" },
      metrics: [{ label: "Latencia", value: "18 ms" }],
    }),
    senal("ble:auris", { antenna: "ble", label: "Auriculares", quality: 0.7, lastHeard: AHORA - 5_000, metrics: [{ label: "RSSI", value: "-66 dBm" }], placement: SECTOR }),
    senal("lora:viejo", { label: "Nodo del cerro", quality: 0.1, lastHeard: AHORA - 9 * 24 * H, metrics: [{ label: "Saltos", value: "2" }], placement: SECTOR }),
  ];
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(AHORA);
  h.mesh = { status: "idle", transport: null, region: null, edges: [], remoteTopologies: [], self: null, nodes: [] };
  h.senales = escena();
  h.filas = [fila("yo", { esEsteDispositivo: true, syncDeviceId: "sync-yo" })];
  h.presencia = { conectado: true, medios: [] };
  window.localStorage.clear();
});
afterEach(() => {
  vi.useRealTimers();
  cleanup();
});

describe("RadarAparatos2D", () => {
  function pintar() {
    const grupos = agruparPorAparato(escena(), { miNeuronaId: "yo", ahora: AHORA });
    const onSeleccionar = vi.fn();
    render(<RadarAparatos2D grupos={grupos} seleccionId={null} onSeleccionar={onSeleccionar} />);
    return { grupos, onSeleccionar };
  }

  it("una marca por aparato (las dos filas de la Mac son una) en la posición que da el módulo", () => {
    const { grupos } = pintar();
    const radar = screen.getByTestId("radar-aparatos-2d");
    const marcas = within(radar).getAllByRole("button", { name: /^(?!Tú)/ });
    expect(marcas).toHaveLength(4);
    const esperado = colocarAparatos(grupos, LIENZO_POR_DEFECTO);
    for (const p of esperado.posiciones) {
      const m = screen.getByTestId(`marca-${p.id}`);
      expect(Number(m.getAttribute("data-x"))).toBeCloseTo(p.x, 1);
      expect(Number(m.getAttribute("data-y"))).toBeCloseTo(p.y, 1);
      expect(m.getAttribute("data-fuente")).toBe(p.fuente);
    }
    expect(solapes(esperado.posiciones, esperado.centroCaja)).toEqual([]);
  });

  it("cada marca dice de dónde sale su posición", () => {
    pintar();
    expect(screen.getByRole("button", { name: /Auriculares.*potencia recibida/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Maggabox.*ida y vuelta/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Nodo del cerro.*2 saltos/ })).toBeInTheDocument();
  });

  it("el SVG llena el recuadro: viewBox con preserveAspectRatio centrado", () => {
    pintar();
    const svg = screen.getByTestId("radar-aparatos-2d").querySelector("svg")!;
    expect(svg.getAttribute("viewBox")).toBe(`0 0 ${LIENZO_POR_DEFECTO.ancho} ${LIENZO_POR_DEFECTO.alto}`);
    expect(svg.getAttribute("preserveAspectRatio")).toBe("xMidYMid meet");
    expect(svg.getAttribute("width")).toBe("100%");
    expect(svg.getAttribute("height")).toBe("100%");
  });

  it("se maneja con el teclado: Intro elige el aparato", () => {
    const { grupos, onSeleccionar } = pintar();
    const box = grupos.find((g) => g.nombre === "Maggabox")!;
    const m = screen.getByTestId(`marca-${box.id}`);
    expect(m).toHaveAttribute("tabindex", "0");
    fireEvent.keyDown(m, { key: "Enter" });
    expect(onSeleccionar).toHaveBeenCalledWith(box.id);
  });
});

describe("Señales · el radar 2D es lo primero", () => {
  it("por defecto se ve el radar 2D, no el lienzo 3D ni su aviso", async () => {
    render(<MapaSenales compacto={false} />);
    await act(async () => { await Promise.resolve(); });
    expect(screen.getByTestId("radar-aparatos-2d")).toBeInTheDocument();
    expect(screen.queryByTestId("escena")).not.toBeInTheDocument();
    expect(screen.queryByText(/El mapa 3D dejó de pintar/)).not.toBeInTheDocument();
    expect(within(screen.getByRole("group", { name: "Tipo de vista" })).getByRole("button", { name: /Radar 2D/ })).toHaveAttribute("aria-pressed", "true");
    // El 3D sigue como opción secundaria.
    fireEvent.click(within(screen.getByRole("group", { name: "Tipo de vista" })).getByRole("button", { name: /Mapa 3D/ }));
    expect(screen.getByTestId("escena")).toBeInTheDocument();
  });

  it("una entrada por aparato; lo no oído hace más de un día, oculto con un control para verlo", async () => {
    render(<MapaSenales compacto={false} />);
    await act(async () => { await Promise.resolve(); });
    const lista = screen.getByRole("list", { name: "Aparatos detectados" });
    expect(within(lista).getAllByRole("button", { name: /MaggaBook/ })).toHaveLength(1);
    expect(within(lista).queryByRole("button", { name: /Nodo del cerro/ })).not.toBeInTheDocument();
    expect(screen.queryByTestId("marca-grupo:senal:lora:viejo")).not.toBeInTheDocument();
    const control = screen.getByRole("button", { name: /Ver 1 desconectado hace más de un día/ });
    expect(control).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(control);
    expect(within(screen.getByRole("list", { name: "Aparatos detectados" })).getByRole("button", { name: /Nodo del cerro/ })).toBeInTheDocument();
    expect(screen.getByTestId("marca-grupo:senal:lora:viejo")).toBeInTheDocument();
  });

  it("cada aparato despliega sus señales por antena con su vínculo, lo que ofrece y opciones (no «Permisos»: no se miden aquí)", async () => {
    render(<MapaSenales compacto={false} />);
    await act(async () => { await Promise.resolve(); });
    fireEvent.click(within(screen.getByRole("list", { name: "Aparatos detectados" })).getByRole("button", { name: /MaggaBook/ }));
    const antenas = screen.getByRole("list", { name: /Antenas de MaggaBook/ });
    expect(within(antenas).getAllByRole("listitem")).toHaveLength(2);
    expect(within(antenas).getAllByText(/Ofrece: cómputo, sincronización/).length).toBeGreaterThan(0);
    expect(within(antenas).queryByText(/Permisos:/)).toBeNull();
    expect(within(antenas).getByText(/Opciones: Sincronizar ahora/)).toBeInTheDocument();
    expect(within(antenas).getAllByText(/Vínculo:/).length).toBeGreaterThan(0);
  });
});
