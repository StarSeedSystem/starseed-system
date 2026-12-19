// @vitest-environment jsdom
/** DIR1217B · pulsar, mantener y parar el control directo de la orbe de Astraura. */
import { act, fireEvent, render } from "@testing-library/react";
import { cleanup, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/components/aurora/quantum-orb", () => ({ QuantumOrb: () => null, prefersReducedMotion: () => false }));
vi.mock("@/components/astraura/astraura-158-presence", () => ({ Astraura158PresenceDot: () => null }));
vi.mock("@/ai/astraura/router", () => ({ ROUTE_EVENT: "ss:ruta-de-prueba", lastRoute: () => null }));
vi.mock("@/context/perimeter-context", () => ({
  usePerimeter: () => ({ activeEdge: null as null, setActiveEdge: vi.fn() }),
}));

import { ControlDirectoOverlay } from "@/components/aurora/control-directo-overlay";

const LONG_PRESS_MS = 480;

const limpiados = vi.fn();
const lienzo = {
  clearRect: limpiados,
  setTransform() {},
  createRadialGradient: () => ({ addColorStop() {} }),
  createLinearGradient: () => ({ addColorStop() {} }),
  fillRect() {},
  save() {},
  restore() {},
  translate() {},
  rotate() {},
  beginPath() {},
  moveTo() {},
  lineTo() {},
  stroke() {},
  fill() {},
  arc() {},
  fillStyle: "",
  strokeStyle: "",
  lineWidth: 1,
  lineCap: "",
  lineJoin: "",
  globalCompositeOperation: "",
};

describe("DIR1217B · control directo overlay de Astraura", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "requestAnimationFrame", "cancelAnimationFrame", "performance", "Date"] });
    HTMLCanvasElement.prototype.getContext = (() => lienzo) as unknown as HTMLCanvasElement["getContext"];
    limpiados.mockClear();
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    window.localStorage.clear();
  });

  it("should not render when abierto is false", () => {
    render(<ControlDirectoOverlay abierto={false} modo="ensayo" nivelDestino="ver" neuronaActiva="neurona actual" onCerrar={() => {}} onParar={() => {}} />);
    const overlay = document.querySelector("[class*='fixed inset'][role='dialog']");
    expect(overlay).toBeNull();
  });

  it("should render when abierto is true", () => {
    render(<ControlDirectoOverlay abierto={true} modo="ensayo" nivelDestino="ver" neuronaActiva="neurona actual" onCerrar={() => {}} onParar={() => {}} />);
    expect(screen.getByText("Control Directo Astraura")).toBeTruthy();
    expect(screen.getByLabelText("Cerrar control directo")).toBeTruthy();
    expect(screen.getByLabelText("Parar control directo")).toBeTruthy();
  });

  it("should call onCerrar when close button is clicked", () => {
    const onCerrar = vi.fn();
    render(<ControlDirectoOverlay abierto={true} modo="ensayo" nivelDestino="ver" neuronaActiva="neurona actual" onCerrar={onCerrar} onParar={() => {}} />);
    const closeButton = screen.getByLabelText("Cerrar control directo");
    expect(closeButton).toBeTruthy();
    fireEvent.click(closeButton);
    expect(onCerrar).toHaveBeenCalledTimes(1);
  });

  it("should stop when stop button is clicked", () => {
    const onParar = vi.fn();
    render(<ControlDirectoOverlay abierto={true} modo="ensayo" nivelDestino="ver" neuronaActiva="neurona actual" onCerrar={() => {}} onParar={onParar} />);
    const stopButton = screen.getByLabelText("Parar control directo");
    expect(stopButton).toBeTruthy();
    fireEvent.click(stopButton);
    expect(onParar).toHaveBeenCalledTimes(1);
  });

  it("should show the mode when rendered", () => {
    render(<ControlDirectoOverlay abierto={true} modo="guia" nivelDestino="controlar" neuronaActiva="neurona Beta" onCerrar={() => {}} onParar={() => {}} />);
    expect(screen.getByText("Guía")).toBeTruthy();
  });

  it("should show the destination level when rendered", () => {
    render(<ControlDirectoOverlay abierto={true} modo="ensayo" nivelDestino="modificar" neuronaActiva="neurona actual" onCerrar={() => {}} onParar={() => {}} />);
    expect(screen.getByText("Modificar")).toBeTruthy();
  });
});