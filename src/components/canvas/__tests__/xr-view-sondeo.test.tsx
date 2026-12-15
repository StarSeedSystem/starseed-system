// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AppearanceProvider } from "@/context/appearance-context";

const mockSondearNavegador = vi.fn();

vi.mock("@/components/xr/shell/sondeo-navegador", () => ({
  sondearNavegador: () => mockSondearNavegador(),
}));

vi.mock("next/dynamic", () => ({
  default: (fn: any) => fn(),
}));

vi.mock("@react-three/fiber", () => ({
  Canvas: ({ children }: { children: React.ReactNode }) => <div data-testid="canvas">{children}</div>,
  useThree: () => ({ gl: {}, scene: {}, camera: {} }),
  useFrame: vi.fn(),
}));

vi.mock("@react-three/rapier", () => ({
  Physics: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  RigidBody: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  Collider: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  useRapier: vi.fn(() => ({ world: { gravity: { set: vi.fn() } } })),
}));

function setupMatchMedia(matches = false) {
  const mq = { matches, addEventListener: vi.fn(), removeEventListener: vi.fn() };
  vi.stubGlobal("matchMedia", () => mq);
  return mq;
}

const blocks = [
  { id: "b1", kind: "text", x: 0, y: 0, w: 1, h: 1, title: "Bloque 1", data: { texto: "Hola" } },
  { id: "b2", kind: "image", x: 1, y: 0, w: 1, h: 1, title: "Bloque 2", data: { nombre: "Imagen" } },
];

function renderCrudo(ui: React.ReactElement) {
  return render(<AppearanceProvider>{ui}</AppearanceProvider>);
}

describe("xr-view-sondeo", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("muestra botón VR cuando sondeo devuelve tieneXR=true, vr=true, ar=false", async () => {
    mockSondearNavegador.mockResolvedValue({
      ua: "Test Browser",
      seguro: true,
      tieneXR: true,
      vr: true,
      ar: false,
      ofreceSesion: false,
      tactil: false,
      webgl2: true,
      webgpu: false,
      instalada: false,
    });

    setupMatchMedia(false);

    const { default: XRView } = await import("@/components/canvas/xr-view");
    renderCrudo(<XRView blocks={blocks} onExit={vi.fn()} />);

    expect(screen.getByText("Comprobando soporte WebXR…")).toBeTruthy();

    await vi.waitFor(() => {
      expect(screen.getByText("Entrar en VR")).toBeTruthy();
    });

    expect(screen.queryByText("Entrar en AR")).toBeFalsy();
  });

  it("muestra botón AR cuando sondeo devuelve tieneXR=true, vr=false, ar=true", async () => {
    mockSondearNavegador.mockResolvedValue({
      ua: "Test Browser",
      seguro: true,
      tieneXR: true,
      vr: false,
      ar: true,
      ofreceSesion: false,
      tactil: true,
      webgl2: true,
      webgpu: false,
      instalada: false,
    });

    setupMatchMedia(false);

    const { default: XRView } = await import("@/components/canvas/xr-view");
    renderCrudo(<XRView blocks={blocks} onExit={vi.fn()} />);

    await vi.waitFor(() => {
      expect(screen.getByText("Entrar en AR")).toBeTruthy();
    });

    expect(screen.queryByText("Entrar en VR")).toBeFalsy();
  });

  it("muestra ambos botones VR y AR cuando sondeo devuelve tieneXR=true, vr=true, ar=true", async () => {
    mockSondearNavegador.mockResolvedValue({
      ua: "Test Browser",
      seguro: true,
      tieneXR: true,
      vr: true,
      ar: true,
      ofreceSesion: true,
      tactil: false,
      webgl2: true,
      webgpu: false,
      instalada: false,
    });

    setupMatchMedia(false);

    const { default: XRView } = await import("@/components/canvas/xr-view");
    renderCrudo(<XRView blocks={blocks} onExit={vi.fn()} />);

    await vi.waitFor(() => {
      expect(screen.getByText("Entrar en VR")).toBeTruthy();
    });

    expect(screen.getByText("Entrar en AR")).toBeTruthy();
  });

  it("muestra mensaje de 'VR/AR no disponible' cuando sondeo devuelve tieneXR=false", async () => {
    mockSondearNavegador.mockResolvedValue({
      ua: "Test Browser",
      seguro: true,
      tieneXR: false,
      vr: null,
      ar: null,
      ofreceSesion: false,
      tactil: false,
      webgl2: true,
      webgpu: false,
      instalada: false,
    });

    setupMatchMedia(false);

    const { default: XRView } = await import("@/components/canvas/xr-view");
    renderCrudo(<XRView blocks={blocks} onExit={vi.fn()} />);

    expect(await screen.findByText("VR/AR no disponible")).toBeTruthy();
    expect(screen.queryByText("Entrar en VR")).toBeFalsy();
    expect(screen.queryByText("Entrar en AR")).toBeFalsy();
  });

  it("muestra fallback cuando sondeo falla", async () => {
    mockSondearNavegador.mockRejectedValue(new Error("Network error"));

    setupMatchMedia(false);

    const { default: XRView } = await import("@/components/canvas/xr-view");
    renderCrudo(<XRView blocks={blocks} onExit={vi.fn()} />);

    expect(await screen.findByText("VR/AR no disponible")).toBeTruthy();
    expect(mockSondearNavegador).toHaveBeenCalled();
  });
});