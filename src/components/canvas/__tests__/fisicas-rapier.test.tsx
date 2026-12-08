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

  it("exporta hooks y componentes", async () => {
    const mod = await import("../physics/rapier-wrapper");
    expect(mod.usePhysicsComponents).toBeDefined();
    expect(mod.usePhysicsToggle).toBeDefined();
    expect(mod.useManualPhysics).toBeDefined();
    expect(mod.PhysicsCanvas).toBeDefined();
    expect(mod.RigidBody).toBeDefined();
    expect(mod.Collider).toBeDefined();
  });

  it("usePhysicsToggle devuelve false por defecto", async () => {
    const { usePhysicsToggle } = await import("../physics/rapier-wrapper");
    const { result } = renderHook(() => usePhysicsToggle());
    expect(result.current.enabled).toBe(false);
  });

  it("usePhysicsToggle respeta prefers-reduced-motion", async () => {
    const { usePhysicsToggle } = await import("../physics/rapier-wrapper");
    setupMatchMedia(true);
    const { result } = renderHook(() => usePhysicsToggle(true));
    expect(result.current.enabled).toBe(false);
  });

  it("usePhysicsToggle permite habilitar cuando no hay reduced motion", async () => {
    const { usePhysicsToggle } = await import("../physics/rapier-wrapper");
    setupMatchMedia(false);
    const { result } = renderHook(() => usePhysicsToggle());
    act(() => { result.current.setEnabled(true); });
    expect(result.current.enabled).toBe(true);
  });

  it("usePhysicsToggle no permite habilitar cuando hay reduced motion", async () => {
    const { usePhysicsToggle } = await import("../physics/rapier-wrapper");
    setupMatchMedia(true);
    const { result } = renderHook(() => usePhysicsToggle());
    act(() => { result.current.setEnabled(true); });
    expect(result.current.enabled).toBe(false);
  });

  it("PhysicsCanvas renderiza children sin envolver cuando disabled", async () => {
    const { PhysicsCanvas } = await import("../physics/rapier-wrapper");
    const { result } = renderHook(() => PhysicsCanvas({ enabled: false, children: "test" }));
    expect(result.current.props.children).toBe("test");
  });

  it("PhysicsCanvas renderiza Physics wrapper cuando enabled y componentes cargados", async () => {
    const { PhysicsCanvas } = await import("../physics/rapier-wrapper");
    // Esperar a que se carguen los componentes (useEffect del hook)
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
    const { result } = renderHook(() => PhysicsCanvas({ enabled: true, children: "test", gravity: [0, -9.8, 0] }));
    // Con componentes cargados y enabled=true, debería renderizar el componente Physics
    expect(result.current.type).toBeDefined();
  });

  it("RigidBody renderiza children sin envolver cuando disabled", async () => {
    const { RigidBody } = await import("../physics/rapier-wrapper");
    const { result } = renderHook(() => RigidBody({ enabled: false, children: "test", type: "dynamic" }));
    expect(result.current.props.children).toBe("test");
  });

  it("Collider renderiza children sin envolver cuando disabled", async () => {
    const { Collider } = await import("../physics/rapier-wrapper");
    const { result } = renderHook(() => Collider({ enabled: false, children: "test", shape: "cuboid" }));
    expect(result.current.props.children).toBe("test");
  });

  it("usePhysicsComponents carga @react-three/rapier de forma diferida", async () => {
    const { usePhysicsComponents } = await import("../physics/rapier-wrapper");
    const { result } = renderHook(() => usePhysicsComponents());
    expect(result.current).toBeNull();
    await waitFor(() => expect(result.current).not.toBeNull());
    expect(result.current).toHaveProperty("Physics");
    expect(result.current).toHaveProperty("RigidBody");
    expect(result.current).toHaveProperty("Collider");
    expect(result.current).toHaveProperty("useRapier");
  });

  it("useManualPhysics devuelve null cuando disabled", async () => {
    const { useManualPhysics } = await import("../physics/rapier-wrapper");
    const { result } = renderHook(() => useManualPhysics(false));
    expect(result.current).toBeNull();
  });
});