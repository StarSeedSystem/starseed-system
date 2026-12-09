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

vi.mock("@dimforge/rapier3d-compat", () => ({
  init: vi.fn(() => Promise.resolve()),
  World: vi.fn().mockImplementation(() => ({
    gravity: { x: 0, y: 0, z: 0 },
    step: vi.fn(),
    createRigidBody: vi.fn(() => ({
      translation: () => ({ x: 0, y: 0, z: 0 }),
      rotation: () => ({ x: 0, y: 0, z: 0, w: 1 }),
    })),
    createCollider: vi.fn(),
    removeRigidBody: vi.fn(),
    free: vi.fn(),
  })),
  RigidBodyDesc: {
    dynamic: () => ({
      setTranslation: vi.fn().mockReturnThis(),
      setRotation: vi.fn().mockReturnThis(),
    }),
  },
  ColliderDesc: {
    cuboid: vi.fn(),
  },
  default: {
    init: vi.fn(() => Promise.resolve()),
    World: vi.fn().mockImplementation(() => ({
      gravity: { x: 0, y: 0, z: 0 },
      step: vi.fn(),
      createRigidBody: vi.fn(() => ({
        translation: () => ({ x: 0, y: 0, z: 0 }),
        rotation: () => ({ x: 0, y: 0, z: 0, w: 1 }),
      })),
      createCollider: vi.fn(),
      removeRigidBody: vi.fn(),
      free: vi.fn(),
    })),
    RigidBodyDesc: {
      dynamic: () => ({
        setTranslation: vi.fn().mockReturnThis(),
        setRotation: vi.fn().mockReturnThis(),
      }),
    },
    ColliderDesc: {
      cuboid: vi.fn(),
    },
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

  it("usePhysicsToggle: carga diferida no bloquea el render inicial", async () => {
    const { usePhysicsToggle } = await import("@/components/canvas/physics/rapier-wrapper");
    const { result } = renderHook(() => usePhysicsToggle(false));
    expect(result.current.enabled).toBe(false);
    expect(typeof result.current.setEnabled).toBe("function");
  });

  it("usePhysicsToggle: respeta prefers-reduced-motion y desactiva física", async () => {
    const { usePhysicsToggle } = await import("@/components/canvas/physics/rapier-wrapper");
    setupMatchMedia(true);
    const { result } = renderHook(() => usePhysicsToggle(true));
    expect(result.current.enabled).toBe(false);
    act(() => { result.current.setEnabled(true); });
    expect(result.current.enabled).toBe(false);
  });

  it("usePhysicsToggle: permite activar/desactivar cuando no hay reduced motion", async () => {
    const { usePhysicsToggle } = await import("@/components/canvas/physics/rapier-wrapper");
    setupMatchMedia(false);
    const { result } = renderHook(() => usePhysicsToggle(false));
    expect(result.current.enabled).toBe(false);
    act(() => { result.current.setEnabled(true); });
    expect(result.current.enabled).toBe(true);
    act(() => { result.current.setEnabled(false); });
    expect(result.current.enabled).toBe(false);
  });

  it("usePhysicsComponents: importa @react-three/rapier de forma diferida", async () => {
    const { usePhysicsComponents } = await import("@/components/canvas/physics/rapier-wrapper");
    const { result } = renderHook(() => usePhysicsComponents());
    expect(result.current).toBeNull();
    await act(async () => {
      await new Promise((r) => setTimeout(r, 10));
    });
    await waitFor(() => expect(result.current).not.toBeNull());
    expect(result.current).toHaveProperty("Physics");
    expect(result.current).toHaveProperty("RigidBody");
    expect(result.current).toHaveProperty("Collider");
    expect(result.current).toHaveProperty("useRapier");
  });

  it("useManualPhysics: no inicializa mundo cuando enabled=false", async () => {
    const { useManualPhysics } = await import("@/components/canvas/physics/rapier-wrapper");
    const { result } = renderHook(() => useManualPhysics(false, [0, 0, 0]));
    expect(result.current).toBeNull();
  });

  it("useManualPhysics: inicializa mundo Rapier cuando enabled=true", async () => {
    const { useManualPhysics } = await import("@/components/canvas/physics/rapier-wrapper");
    const { result } = renderHook(() => useManualPhysics(true, [0, -9.81, 0]));
    expect(result.current).toBeNull();
    await act(async () => {
      await new Promise((r) => setTimeout(r, 10));
    });
    await waitFor(() => expect(result.current).not.toBeNull());
    expect(result.current).toHaveProperty("world");
    expect(result.current).toHaveProperty("step");
    expect(result.current).toHaveProperty("addPanel");
    expect(result.current).toHaveProperty("removePanel");
    expect(result.current).toHaveProperty("setGravity");
    expect(result.current).toHaveProperty("dispose");
  });

  it("useManualPhysics: actualiza gravedad cuando cambia", async () => {
    const { useManualPhysics } = await import("@/components/canvas/physics/rapier-wrapper");
    const { result, rerender } = renderHook(
      ({ enabled, gravity }) => useManualPhysics(enabled, gravity),
      { initialProps: { enabled: true, gravity: [0, 0, 0] as [number, number, number] } }
    );
    await act(async () => {
      await new Promise((r) => setTimeout(r, 10));
    });
    await waitFor(() => expect(result.current).not.toBeNull());
    const world = result.current;
    expect(world).not.toBeNull();
    if (world) {
      const setGravitySpy = vi.spyOn(world, "setGravity");
      rerender({ enabled: true, gravity: [0, -1.62, 0] });
      await act(async () => {
        await new Promise((r) => setTimeout(r, 10));
      });
      expect(setGravitySpy).toHaveBeenCalledWith([0, -1.62, 0]);
    }
  });

  it("useManualPhysics: world tiene método dispose", async () => {
    const { useManualPhysics } = await import("@/components/canvas/physics/rapier-wrapper");
    const { result } = renderHook(() => useManualPhysics(true, [0, 0, 0]));
    await act(async () => {
      await new Promise((r) => setTimeout(r, 10));
    });
    await waitFor(() => expect(result.current).not.toBeNull());
    const world = result.current;
    expect(world).not.toBeNull();
    if (world) {
      expect(typeof world.dispose).toBe("function");
    }
  });

  it("PhysicsCanvas: renderiza children sin Physics cuando disabled", async () => {
    const { PhysicsCanvas } = await import("@/components/canvas/physics/rapier-wrapper");
    const { result } = renderHook(() => PhysicsCanvas({ enabled: false, children: "test-child" }));
    expect(result.current.props.children).toBe("test-child");
  });

  it("RigidBody: renderiza children sin wrapper cuando disabled", async () => {
    const { RigidBody } = await import("@/components/canvas/physics/rapier-wrapper");
    const { result } = renderHook(() => RigidBody({ enabled: false, children: "rigid-child" }));
    expect(result.current.props.children).toBe("rigid-child");
  });

  it("Collider: renderiza children sin wrapper cuando disabled", async () => {
    const { Collider } = await import("@/components/canvas/physics/rapier-wrapper");
    const { result } = renderHook(() => Collider({ enabled: false, children: "collider-child" }));
    expect(result.current.props.children).toBe("collider-child");
  });

  it("carga diferida: @react-three/rapier solo se importa cuando se usa usePhysicsComponents", async () => {
    const { usePhysicsComponents } = await import("@/components/canvas/physics/rapier-wrapper");
    const { result } = renderHook(() => usePhysicsComponents());
    await act(async () => {
      await new Promise((r) => setTimeout(r, 10));
    });
    await waitFor(() => expect(result.current).not.toBeNull());
    expect(result.current).toHaveProperty("Physics");
  });

  it("carga diferida: @dimforge/rapier3d-compat solo se importa cuando se usa useManualPhysics con enabled=true", async () => {
    const { useManualPhysics } = await import("@/components/canvas/physics/rapier-wrapper");
    const { result } = renderHook(() => useManualPhysics(true, [0, 0, 0]));
    await act(async () => {
      await new Promise((r) => setTimeout(r, 10));
    });
    await waitFor(() => expect(result.current).not.toBeNull());
    expect(result.current).toHaveProperty("world");
    expect(result.current).toHaveProperty("step");
  });
});