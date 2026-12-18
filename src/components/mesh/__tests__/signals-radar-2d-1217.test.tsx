/**
 * Pruebas de las mejoras 2D del radar de señales (SEN1217R):
 * - radar plegable/desplegable (recuerda su estado)
 * - filtros por medio, frecuencia y capa
 * - una entrada por aparato con antenas desplegables
 */
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { DetectedSignal } from "@/ai/astraura/mesh/signals";
import { AHORA, aparato, fila, medioPresencia, senal } from "@/lib/senales/__fixtures__/vivo";

const h = vi.hoisted(() => ({
  senales: [] as unknown[],
  filas: [] as unknown[],
  presencia: { conectado: true, medios: [] as unknown[] },
  mesh: {} as Record<string, unknown>,
  opciones: undefined as unknown,
}));

vi.mock("framer-motion", () => ({ useReducedMotion: () => false }));
vi.mock("@/ai/astraura/mesh", () => ({
  useMeshState: () => h.mesh,
  detectSignals: async () => [],
  subscribeConnectivity: () => () => undefined,
}));
vi.mock("../../use-detected-signals", () => ({ useDetectedSignals: () => ({ signals: h.senales, ble: {}, loadingNeurons: false, unavailable: [], refresh: () => undefined }) }));
vi.mock("../use-detected-signals", () => ({
  useDetectedSignals: (o: unknown) => {
    h.opciones = o;
    return { signals: h.senales, ble: {}, loadingNeurons: false, unavailable: [], refresh: () => undefined };
  },
  ordenarSenalesPorCalidad: (s: DetectedSignal[]) => [...s].sort((a, b) => (b.quality ?? -1) - (a.quality ?? -1) || a.id.localeCompare(b.id)),
}));
vi.mock("@/lib/network/malla-neuronas", () => ({ useMallaNeuronasEstado: () => ({ misDispositivos: h.filas, cercanas: [], loading: false }) }));
vi.mock("@/lib/neurons/presencia", () => ({ usePresenciaNeuronas: () => h.presencia }));
vi.mock("@/lib/malla/registro-enlaces-locales", () => ({ useEnlacesLocales: () => [] }));
vi.mock("@/lib/neurons/medio", () => ({ describirMedio: () => ({ id: "m-yo", tipo: "navegador", etiqueta: "Chrome · localhost" }) }));
vi.mock("@/lib/neurons/senales-medio", async () => ({ medirSenales: async () => (await import("@/lib/senales/__fixtures__/vivo")).SENALES_MEDIO }));
vi.mock("@/lib/consumo/usuario", () => ({ uidActual: async () => "uid-yo" }));
vi.mock("../signal-detail", () => ({
  SignalDetailCard: ({ signal, ficha }: { signal: DetectedSignal; ficha?: { secciones: unknown[] } }) => (
    <div data-testid="ficha">{`Ficha de ${signal.label} · ${ficha?.secciones.length ?? 0} secciones`}</div>
  ),
}));

import { SignalsRadar } from "../signals-radar";

beforeEach(() => {
  h.mesh = { status: "ready", transport: "serial", region: "EU_868", edges: [], remoteTopologies: [], self: undefined, nodes: [] };
  h.senales = [
    senal("lora:7", { label: "Nodo Norte", quality: 0.9, lastHeard: AHORA }),
    aparato("n1", { label: "Mi Mac", quality: 1 }),
    aparato("n2", { label: "Mi Móvil", quality: 0.8 }),
  ];
  h.filas = [fila("yo", { esEsteDispositivo: true }), fila("n1"), fila("n2")];
  h.presencia = { conectado: true, medios: [medioPresencia("n1", "m1"), medioPresencia("n2", "m2")] };
  h.opciones = undefined;
  localStorage.clear();
});
afterEach(() => cleanup());

describe("SignalsRadar 2D mejorado (SEN1217R)", () => {
  test("el radar es plegable/desplegable y recuerda su estado en localStorage", () => {
    render(<SignalsRadar />);
    // Por defecto está desplegado
    expect(screen.getByRole("group", { name: /Radar de señales/ })).toBeInTheDocument();
    // Botón de plegar
    const btnPlegar = screen.getByRole("button", { name: /plegar radar/i });
    fireEvent.click(btnPlegar);
    // Radar plegado: solo se ve el botón de desplegar
    expect(screen.queryByRole("group", { name: /Radar de señales/ })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /desplegar radar/i })).toBeInTheDocument();
    // Recarga: el estado se guarda en localStorage
    cleanup();
    render(<SignalsRadar />);
    expect(screen.queryByRole("group", { name: /Radar de señales/ })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /desplegar radar/i })).toBeInTheDocument();
    // Desplegar
    fireEvent.click(screen.getByRole("button", { name: /desplegar radar/i }));
    expect(screen.getByRole("group", { name: /Radar de señales/ })).toBeInTheDocument();
  });

  test("filtros por medio, frecuencia y capa funcionan y se muestran activos", () => {
    render(<SignalsRadar />);
    // Abrir panel de filtros
    const btnFiltros = screen.getByRole("button", { name: /filtros/i });
    fireEvent.click(btnFiltros);
    // Filtro por medio (p.ej. LoRa)
    const chkLora = screen.getByRole("checkbox", { name: /lora/i });
    fireEvent.click(chkLora);
    // El badge "activos" aparece en el botón de filtros (como texto)
    expect(screen.getByText(/activos/i)).toBeInTheDocument();
    // Filtro por frecuencia (rango)
    const inpFreqDesde = screen.getByLabelText(/frecuencia desde/i);
    fireEvent.change(inpFreqDesde, { target: { value: "868000" } });
    const inpFreqHasta = screen.getByLabelText(/frecuencia hasta/i);
    fireEvent.change(inpFreqHasta, { target: { value: "870000" } });
    // Filtro por capa (p.ej. propia)
    const chkPropia = screen.getByRole("checkbox", { name: /propia/i });
    fireEvent.click(chkPropia);
    // Limpiar filtros
    const btnLimpiar = screen.getByRole("button", { name: /limpiar/i });
    fireEvent.click(btnLimpiar);
    expect(screen.queryByText(/activos/i)).not.toBeInTheDocument();
  });

  test("una entrada por aparato con sus antenas desplegables", () => {
    render(<SignalsRadar />);
    // Cada aparato aparece como una entrada agrupada (en el SVG como botón)
    expect(screen.getByRole("button", { name: /Mi Mac/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Mi Móvil/i })).toBeInTheDocument();
    // Al pulsar el aparato, se despliegan sus antenas/medios
    const btnMac = screen.getByRole("button", { name: /Mi Mac/i });
    fireEvent.click(btnMac);
    // Se muestran los medios/antenas de ese aparato (texto en el SVG)
    expect(screen.getByText("Chrome · m1")).toBeInTheDocument();
    // Volver a pulsar lo pliega
    fireEvent.click(btnMac);
    expect(screen.queryByText("Chrome · m1")).not.toBeInTheDocument();
  });

  test("información al pasar/tocar: neurona, cuenta, perfil activo, medio, intensidad", () => {
    render(<SignalsRadar />);
    // Para aparato: neurona, cuenta, perfil, medio, intensidad
    const btnMac = screen.getByRole("button", { name: /Mi Mac/i });
    fireEvent.mouseEnter(btnMac);
    const tooltipMac = screen.getByRole("tooltip");
    // Verificar que existen las etiquetas (label) en el tooltip
    expect(within(tooltipMac).getByText("Neurona:")).toBeInTheDocument();
    expect(within(tooltipMac).getByText("Cuenta:")).toBeInTheDocument();
    expect(within(tooltipMac).getByText("Perfil:")).toBeInTheDocument();
    expect(within(tooltipMac).getByText("Medio:")).toBeInTheDocument();
    expect(within(tooltipMac).getByText("Intensidad:")).toBeInTheDocument();
  });

  test("acercar y alejar (zoom) en el radar 2D", () => {
    render(<SignalsRadar />);
    const btnZoomIn = screen.getByRole("button", { name: /acercar/i });
    const btnZoomOut = screen.getByRole("button", { name: /alejar/i });
    // Por defecto zoom 1
    expect(screen.getByText(/100%/i)).toBeInTheDocument();
    fireEvent.click(btnZoomIn);
    expect(screen.getByText(/150%/i)).toBeInTheDocument();
    fireEvent.click(btnZoomIn);
    expect(screen.getByText(/200%/i)).toBeInTheDocument();
    fireEvent.click(btnZoomOut);
    expect(screen.getByText(/150%/i)).toBeInTheDocument();
    fireEvent.click(btnZoomOut);
    expect(screen.getByText(/100%/i)).toBeInTheDocument();
  });

  test("anillos de distancia rotulados con GPS real y estimaciones RF", () => {
    render(<SignalsRadar />);
    // Los anillos se dibujan con etiquetas en el SVG (text elements)
    const anilloTexts = screen.getAllByText(/≈/i); // estimaciones RF llevan ≈
    expect(anilloTexts.length).toBeGreaterThan(0);
    // Al menos una distancia en km o m
    const distTexts = screen.getAllByText(/km|m/i);
    expect(distTexts.length).toBeGreaterThan(0);
  });

  test("leyenda de medios y colores visible", () => {
    render(<SignalsRadar showLegend />);
    expect(screen.getByLabelText("Leyenda corta")).toBeInTheDocument();
    // La leyenda corta en modo compacto solo muestra "Núcleo = calidad"
    const leyendaCorta = screen.getByLabelText("Leyenda corta");
    expect(within(leyendaCorta).getByText(/núcleo = calidad/i)).toBeInTheDocument();
    // "línea = enlace" y "punto = estado" solo se muestran en modo no compacto
  });
});

// Helper para within
import { within } from "@testing-library/react";
