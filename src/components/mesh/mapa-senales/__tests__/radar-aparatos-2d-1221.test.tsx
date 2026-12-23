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
import { guardarPosicionCruda } from "@/lib/senales/geo/almacen-posicion";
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

describe("(1221) radar 2D: foco, orientación, ocultos y redimensionado", () => {
  function pintar(grupos = agruparPorAparato(escena(), { miNeuronaId: "yo", ahora: AHORA })) {
    render(<RadarAparatos2D grupos={grupos} seleccionId={null} onSeleccionar={vi.fn()} />);
    return grupos;
  }

  it("cada marca lleva su anillo de foco propio, visible solo con el foco del teclado", () => {
    const grupos = pintar();
    for (const g of grupos.filter((x) => !x.esYo)) {
      const marca = screen.getByTestId(`marca-${g.id}`);
      expect(marca.getAttribute("class")).toMatch(/\bgroup\b/);
      const anillo = within(marca as unknown as HTMLElement).getByTestId(`foco-${g.id}`);
      expect(anillo.getAttribute("class")).toMatch(/opacity-0/);
      expect(anillo.getAttribute("class")).toMatch(/group-focus-visible:opacity-100/);
    }
  });

  it("la leyenda avisa «orientación sin medir» cuando el rumbo sale de un ángulo fijo por aparato", () => {
    pintar();
    expect(within(screen.getByRole("list", { name: "De dónde sale cada posición" })).getByText(/orientación sin medir/)).toBeInTheDocument();
  });

  it("sin aparatos no hay aviso de orientación", () => {
    pintar([]);
    expect(screen.queryByText(/orientación sin medir/)).not.toBeInTheDocument();
  });

  it("el ResizeObserver no recoloca en cada aviso: junta los avisos en un fotograma", () => {
    const cbs: ResizeObserverCallback[] = [];
    const rafs: FrameRequestCallback[] = [];
    vi.stubGlobal("ResizeObserver", class {
      constructor(cb: ResizeObserverCallback) { cbs.push(cb); }
      observe() {}
      unobserve() {}
      disconnect() {}
    });
    vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => { rafs.push(cb); return rafs.length; });
    vi.stubGlobal("cancelAnimationFrame", () => undefined);
    try {
      pintar();
      const svg = screen.getByTestId("radar-aparatos-2d").querySelector("svg")!;
      const caja = screen.getByTestId("radar-aparatos-2d").firstElementChild as HTMLElement;
      caja.getBoundingClientRect = () => ({ width: 2000, height: 1000, x: 0, y: 0, top: 0, left: 0, right: 2000, bottom: 1000, toJSON: () => ({}) });
      const antes = rafs.length;
      act(() => { for (let i = 0; i < 3; i++) cbs[0]([], {} as ResizeObserver); });
      expect(svg.getAttribute("viewBox")).toBe(`0 0 ${LIENZO_POR_DEFECTO.ancho} ${LIENZO_POR_DEFECTO.alto}`);
      expect(rafs.length - antes).toBe(1);
      act(() => { rafs[rafs.length - 1](0); });
      expect(svg.getAttribute("viewBox")).toBe("0 0 2000 1000");
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("si lo elegido queda oculto (viejo), su ficha se cierra; el recuento cuenta solo lo visible", async () => {
    render(<MapaSenales compacto={false} />);
    await act(async () => { await Promise.resolve(); });
    const textoRecuento = () => screen.getAllByText(/\d+ aparatos? .*· \d+ antenas?(, de mejor| \(de )/)[0].textContent ?? "";
    const total = (t: string) => {
      const m = t.match(/(\d+) aparatos?(?: \+ (\d+) sin identificar)? · (\d+) antenas?/)!;
      return { aparatos: Number(m[1]) + Number(m[2] ?? 0), antenas: Number(m[3]) };
    };
    const oculto = total(textoRecuento());
    const control = screen.getByRole("button", { name: /Ver 1 desconectado hace más de un día/ });
    fireEvent.click(control);
    const conViejo = total(textoRecuento());
    expect(conViejo.aparatos).toBe(oculto.aparatos + 1);
    expect(conViejo.antenas).toBe(oculto.antenas + 1);
    // Elegir la antena del nodo viejo abre su ficha…
    fireEvent.click(within(screen.getByRole("list", { name: "Aparatos detectados" })).getByRole("button", { name: /Nodo del cerro/ }));
    const antenas = screen.getByRole("list", { name: /Antenas de Nodo del cerro/ });
    fireEvent.click(within(antenas).getAllByRole("button")[0]);
    expect(screen.getByTestId("ficha")).toHaveTextContent("Ficha de Nodo del cerro");
    // …y al volver a ocultar lo viejo, la ficha se cierra.
    fireEvent.click(screen.getByRole("button", { name: /desconectado hace más de un día/ }));
    expect(screen.queryByTestId("ficha")).not.toBeInTheDocument();
  });
});

describe("(RAD1222) ocultar el radar y posiciones de la cuenta", () => {
  const montar = async () => {
    render(<MapaSenales compacto={false} />);
    await act(async () => { await Promise.resolve(); });
  };

  it("«Ocultar radar» deja solo la lista, se recuerda y «Mostrar radar» lo devuelve", async () => {
    await montar();
    fireEvent.click(screen.getByRole("button", { name: "Ocultar radar" }));
    expect(screen.queryByTestId("lienzo-senales")).not.toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Tipo de vista" })).not.toBeInTheDocument();
    expect(within(screen.getByRole("list", { name: "Aparatos detectados" })).getByRole("button", { name: /MaggaBook/ })).toBeInTheDocument();
    cleanup();
    await montar();
    expect(screen.queryByTestId("lienzo-senales")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Mostrar radar" }));
    expect(screen.getByTestId("radar-aparatos-2d")).toBeInTheDocument();
  });

  it("la cabecera cuenta las posiciones que enseña el radar", async () => {
    await montar();
    const fuentes = screen.getAllByTestId(/^marca-/).map((m) => m.getAttribute("data-fuente"));
    const n = (f: string) => fuentes.filter((x) => x === f).length;
    expect(screen.getByText(`${n("gps")} con GPS real`)).toBeInTheDocument();
    expect(screen.getByText(`${n("rssi")} por radiofrecuencia`)).toBeInTheDocument();
    expect(screen.getByText(`${n("sin medir")} sin posición`)).toBeInTheDocument();
  });

  it("sin la ubicación de este aparato ofrece activarla; con ella, el aviso se va", async () => {
    await montar();
    expect(screen.getByRole("button", { name: "Usar mi ubicación" })).toBeInTheDocument();
    act(() => guardarPosicionCruda({ lat: 19.4, lon: -99.1, precisionM: 10, t: AHORA }));
    expect(screen.queryByRole("button", { name: "Usar mi ubicación" })).not.toBeInTheDocument();
  });

  it("con las dos ubicaciones la marca va por GPS y la leyenda dice dónde está el norte", () => {
    const grupos = agruparPorAparato(escena(), { miNeuronaId: "yo", ahora: AHORA });
    const box = grupos.find((g) => g.nombre === "Maggabox")!;
    const neurona = box.claves.find((c) => c.startsWith("neurona:"))!.slice("neurona:".length);
    const miGps = { lat: 19.4, lon: -99.1, precisionM: 10, t: AHORA };
    render(<RadarAparatos2D grupos={grupos} miGps={miGps} posiciones={{ [neurona]: { ...miGps, lat: 19.41 } }} ahora={AHORA} seleccionId={null} onSeleccionar={vi.fn()} />);
    expect(screen.getByTestId(`marca-${box.id}`)).toHaveAttribute("data-fuente", "gps");
    expect(screen.getByText(/arriba es el norte/)).toBeInTheDocument();
  });
});
