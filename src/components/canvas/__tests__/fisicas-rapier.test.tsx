// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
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

vi.mock("@dimforge/rapier3d-compat", () => ({
  init: vi.fn().mockResolvedValue(undefined),
  World: vi.fn().mockImplementation(() => ({
    step: vi.fn(),
    createRigidBody: vi.fn().mockReturnValue({}),
    createCollider: vi.fn().mockReturnValue({}),
    removeRigidBody: vi.fn(),
    gravity: { x: 0, y: 0, z: 0 },
    free: vi.fn(),
  })),
  RigidBodyDesc: {
    dynamic: vi.fn().mockReturnValue({
      setTranslation: vi.fn().mockReturnThis(),
      setRotation: vi.fn().mockReturnThis(),
    }),
  },
  ColliderDesc: {
    cuboid: vi.fn().mockReturnValue({}),
  },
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

  it("exporta hooks y componentes públicos", async () => {
    const mod = await import("../physics/rapier-wrapper");
    expect(mod.usePhysicsComponents).toBeDefined();
    expect(mod.usePhysicsToggle).toBeDefined();
    expect(mod.useManualPhysics).toBeDefined();
    expect(mod.PhysicsCanvas).toBeDefined();
    expect(mod.RigidBody).toBeDefined();
    expect(mod.Collider).toBeDefined();
  });

  it("usePhysicsToggle devuelve false por defecto (apagado)", async () => {
    const { usePhysicsToggle } = await import("../physics/rapier-wrapper");
    const { result } = renderHook(() => usePhysicsToggle());
    expect(result.current.enabled).toBe(false);
  });

  it("usePhysicsToggle respeta prefers-reduced-motion y fuerza disabled", async () => {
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

  it("usePhysicsToggle ignora setEnabled(true) cuando reduced motion está activo", async () => {
    const { usePhysicsToggle } = await import("../physics/rapier-wrapper");
    setupMatchMedia(true);
    const { result } = renderHook(() => usePhysicsToggle());
    act(() => { result.current.setEnabled(true); });
    expect(result.current.enabled).toBe(false);
  });

  it("PhysicsCanvas renderiza children sin envolver cuando disabled", async () => {
    const { PhysicsCanvas } = await import("../physics/rapier-wrapper");
    const { result } = renderHook(() => PhysicsCanvas({ enabled: false, children: "test-children" }));
    expect(result.current.props.children).toBe("test-children");
  });

  it("RigidBody renderiza children sin envolver cuando disabled", async () => {
    const { RigidBody } = await import("../physics/rapier-wrapper");
    const { result } = renderHook(() => RigidBody({ enabled: false, children: "test-children" }));
    expect(result.current.props.children).toBe("test-children");
  });

  it("Collider renderiza children sin envolver cuando disabled", async () => {
    const { Collider } = await import("../physics/rapier-wrapper");
    const { result } = renderHook(() => Collider({ enabled: false, children: "test-children" }));
    expect(result.current.props.children).toBe("test-children");
  });

  it("usePhysicsComponents carga el módulo Rapier de forma diferida", async () => {
    const { usePhysicsComponents } = await import("../physics/rapier-wrapper");
    const { result } = renderHook(() => usePhysicsComponents());
    expect(result.current).toBeNull();
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(result.current).not.toBeNull();
    expect(result.current?.Physics).toBeDefined();
    expect(result.current?.RigidBody).toBeDefined();
    expect(result.current?.Collider).toBeDefined();
    expect(result.current?.useRapier).toBeDefined();
  });

  it("useManualPhysics retorna null cuando disabled", async () => {
    const { useManualPhysics } = await import("../physics/rapier-wrapper");
    const { result } = renderHook(() => useManualPhysics(false));
    expect(result.current).toBeNull();
  });

  it("useManualPhysics inicializa mundo Rapier cuando enabled", async () => {
    const { useManualPhysics } = await import("../physics/rapier-wrapper");
    const { result } = renderHook(() => useManualPhysics(true));
    expect(result.current).toBeNull();
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(result.current).not.toBeNull();
    expect(result.current?.world).toBeDefined();
    expect(result.current?.step).toBeDefined();
    expect(result.current?.addPanel).toBeDefined();
    expect(result.current?.removePanel).toBeDefined();
    expect(result.current?.setGravity).toBeDefined();
    expect(result.current?.dispose).toBeDefined();
  });

  it("useManualPhysics usa gravedad cero por defecto", async () => {
    const { useManualPhysics } = await import("../physics/rapier-wrapper");
    const { result } = renderHook(() => useManualPhysics(true));
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
    const rapierCompat = await import("@dimforge/rapier3d-compat");
    expect(rapierCompat.World).toHaveBeenCalledWith({ x: 0, y: 0, z: 0 });
  });

  it("useManualPhysics respeta gravedad personalizada", async () => {
    const { useManualPhysics } = await import("../physics/rapier-wrapper");
    const { result } = renderHook(() => useManualPhysics(true, [0, -9.81, 0]));
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
    const rapierCompat = await import("@dimforge/rapier3d-compat");
    expect(rapierCompat.World).toHaveBeenCalledWith({ x: 0, y: -9.81, z: 0 });
  });

  it("useManualPhysics actualiza gravedad cuando cambia", async () => {
    const { useManualPhysics } = await import("../physics/rapier-wrapper");
    const { result, rerender } = renderHook(
      ({ gravity }) => useManualPhysics(true, gravity),
      { initialProps: { gravity: [0, 0, 0] as [number, number, number] } }
    );
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
    const world = result.current?.world;
    rerender({ gravity: [0, -9.81, 0] });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(world?.gravity).toEqual({ x: 0, y: -9.81, z: 0 });
  });
});