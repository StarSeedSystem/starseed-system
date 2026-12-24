// @vitest-environment jsdom
import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/dynamic", () => ({
  default: vi.fn((loader) => {
    const Mod = vi.fn(({ children }) => children);
    return Mod;
  }),
}));

vi.mock("@react-three/rapier", () => ({
  Physics: vi.fn(({ children }) => children),
  RigidBody: vi.fn(({ children }) => children),
  Collider: vi.fn(({ children }) => children),
  useRapier: vi.fn(() => ({ world: { gravity: { set: vi.fn() } } })),
}));

function setupMatchMedia(matches = false) {
  const mq = { matches, addEventListener: vi.fn(), removeEventListener: vi.fn() };
  vi.stubGlobal("matchMedia", () => mq);
  return mq;
}

describe("fisicas-rapier: interruptor y carga diferida", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    setupMatchMedia(false);
  });

  it("usePhysicsToggle devuelve enabled=false por defecto", async () => {
    const { usePhysicsToggle } = await import("@/components/canvas/physics/rapier-wrapper");
    const { result } = renderHook(() => usePhysicsToggle());
    expect(result.current.enabled).toBe(false);
  });

  it("usePhysicsToggle respeta prefers-reduced-motion y fuerza disabled", async () => {
    const { usePhysicsToggle } = await import("@/components/canvas/physics/rapier-wrapper");
    setupMatchMedia(true);
    const { result } = renderHook(() => usePhysicsToggle(true));
    expect(result.current.enabled).toBe(false);
  });

  it("usePhysicsToggle permite habilitar cuando no hay reduced motion", async () => {
    const { usePhysicsToggle } = await import("@/components/canvas/physics/rapier-wrapper");
    setupMatchMedia(false);
    const { result } = renderHook(() => usePhysicsToggle());
    act(() => { result.current.setEnabled(true); });
    expect(result.current.enabled).toBe(true);
  });

  it("usePhysicsToggle no permite habilitar si reduced-motion cambia a true", async () => {
    const { usePhysicsToggle } = await import("@/components/canvas/physics/rapier-wrapper");
    const mq = setupMatchMedia(false);
    const { result } = renderHook(() => usePhysicsToggle());
    act(() => { result.current.setEnabled(true); });
    expect(result.current.enabled).toBe(true);

    act(() => { mq.addEventListener.mock.calls[0][1]({ matches: true }); });
    expect(result.current.enabled).toBe(false);
  });

  it("carga diferida: usePhysicsComponents devuelve null antes de cargar el módulo", async () => {
    const { usePhysicsComponents } = await import("@/components/canvas/physics/rapier-wrapper");
    const { result } = renderHook(() => usePhysicsComponents());
    expect(result.current).toBeNull();
  });

  it("carga diferida: usePhysicsComponents devuelve componentes tras importar @react-three/rapier", async () => {
    const { usePhysicsComponents } = await import("@/components/canvas/physics/rapier-wrapper");
    const { result } = renderHook(() => usePhysicsComponents());
    // La importación puede tardar más de una vuelta del reloj en una máquina cargada: se espera al resultado.
    await waitFor(() => expect(result.current).not.toBeNull(), { timeout: 5000 });
    expect(result.current?.Physics).toBeDefined();
    expect(result.current?.RigidBody).toBeDefined();
    expect(result.current?.Collider).toBeDefined();
    expect(result.current?.useRapier).toBeDefined();
  });

  it("PhysicsCanvas renderiza children sin envolver cuando disabled", async () => {
    const { PhysicsCanvas } = await import("@/components/canvas/physics/rapier-wrapper");
    const { result } = renderHook(() => PhysicsCanvas({ enabled: false, children: "test-child" }));
    expect(result.current.props.children).toBe("test-child");
  });

  it("RigidBody renderiza children sin envolver cuando disabled", async () => {
    const { RigidBody } = await import("@/components/canvas/physics/rapier-wrapper");
    const { result } = renderHook(() => RigidBody({ enabled: false, children: "test-child" }));
    expect(result.current.props.children).toBe("test-child");
  });

  it("Collider renderiza children sin envolver cuando disabled", async () => {
    const { Collider } = await import("@/components/canvas/physics/rapier-wrapper");
    const { result } = renderHook(() => Collider({ enabled: false, children: "test-child" }));
    expect(result.current.props.children).toBe("test-child");
  });
});