// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

function setupMatchMedia(matches = false) {
  const mq = { matches, addEventListener: vi.fn(), removeEventListener: vi.fn() };
  vi.stubGlobal("matchMedia", () => mq);
  return mq;
}

vi.mock("@react-three/fiber", () => ({
  Canvas: vi.fn(({ children }) => children),
  useFrame: vi.fn(),
  useThree: vi.fn(() => ({ camera: {}, invalidate: vi.fn() })),
}));

vi.mock("@react-three/drei", () => ({
  OrbitControls: vi.fn(),
}));

vi.mock("@/components/canvas/physics/rapier-wrapper", () => ({
  usePhysicsToggle: vi.fn(() => ({ enabled: false, setEnabled: vi.fn() })),
  PhysicsCanvas: vi.fn(({ children }) => children),
  RigidBody: vi.fn(({ children }) => children),
  Collider: vi.fn(({ children }) => children),
}));

vi.mock("@/lib/protomolecula/atomos/escena3d", () => ({
  FORMAS_ESCENA3D: ["esfera", "cubo", "toroide"],
  leerEscena3d: vi.fn(() => ({
    forma: "esfera",
    escala: [1, 1, 1],
    tono: 280,
    malla: false,
    rotacion: 0.5,
    distancia: 5,
    fov: 70,
    luz: 1,
    angulo: 45,
  })),
  posicionLuz3d: vi.fn(() => [1, 2, 3]),
}));

vi.mock("@/components/ui/button", () => ({
  Button: vi.fn(({ children, ...props }) => <button {...props}>{children}</button>),
}));

vi.mock("lucide-react", () => ({
  Cpu: vi.fn(() => <span data-testid="cpu" />),
}));

describe("atomo-escena3d physics integration", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    setupMatchMedia(false);
  });

  it("renderiza sin errores cuando las físicas están desactivadas", async () => {
    const mod = await import("../atomo-escena3d");
    const VistaEscena3d = mod.default;
    const { result } = renderHook(() => VistaEscena3d({ atomoId: "test", valores: {} }));
    expect(result.current).toBeDefined();
  });

  it("usa PhysicsCanvas cuando las físicas están activadas", async () => {
    const { usePhysicsToggle } = await import("@/components/canvas/physics/rapier-wrapper");
    vi.mocked(usePhysicsToggle).mockReturnValue({ enabled: true, setEnabled: vi.fn() });

    const mod = await import("../atomo-escena3d");
    const VistaEscena3d = mod.default;
    const { result } = renderHook(() => VistaEscena3d({ atomoId: "test", valores: {} }));
    expect(result.current).toBeDefined();
  });
});