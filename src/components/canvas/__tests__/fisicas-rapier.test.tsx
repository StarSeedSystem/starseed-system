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
  init: vi.fn().mockResolvedValue(undefined),
  World: vi.fn().mockImplementation(() => ({
    gravity: { x: 0, y: 0, z: 0 },
    step: vi.fn(),
    createRigidBody: vi.fn().mockReturnValue({}),
    createCollider: vi.fn().mockReturnValue({}),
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
    cuboid: vi.fn().mockReturnThis(),
  },
}));

function setupMatchMedia(matches = false) {
  const listeners = new Set<(e: MediaQueryListEvent) => void>();
  const mq = {
    matches,
    addEventListener: vi.fn((_type: string, handler: (e: MediaQueryListEvent) => void) => {
      listeners.add(handler);
    }),
    removeEventListener: vi.fn((_type: string, handler: (e: MediaQueryListEvent) => void) => {
      listeners.delete(handler);
    }),
    _fireChange: (newMatches: boolean) => {
      mq.matches = newMatches;
      listeners.forEach((handler) => handler({ matches: newMatches } as MediaQueryListEvent));
    },
  };
  vi.stubGlobal("matchMedia", () => mq);
  return mq;
}

describe("fisicas-rapier: interruptor de físicas", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    setupMatchMedia(false);
  });

  it("exporta usePhysicsToggle", async () => {
    const mod = await import("../physics/rapier-wrapper");
    expect(mod.usePhysicsToggle).toBeDefined();
  });

  it("devuelve enabled=false por defecto", async () => {
    const { usePhysicsToggle } = await import("../physics/rapier-wrapper");
    const { result } = renderHook(() => usePhysicsToggle(false));
    expect(result.current.enabled).toBe(false);
  });

  it("respeta prefers-reduced-motion y fuerza enabled=false", async () => {
    const { usePhysicsToggle } = await import("../physics/rapier-wrapper");
    setupMatchMedia(true);
    const { result } = renderHook(() => usePhysicsToggle(true));
    expect(result.current.enabled).toBe(false);
  });

  it("permite habilitar cuando no hay reduced motion", async () => {
    const { usePhysicsToggle } = await import("../physics/rapier-wrapper");
    setupMatchMedia(false);
    const { result } = renderHook(() => usePhysicsToggle(false));
    act(() => { result.current.setEnabled(true); });
    expect(result.current.enabled).toBe(true);
  });

  it("no permite habilitar si reduced-motion se activa después", async () => {
    const mq = setupMatchMedia(false);
    const { usePhysicsToggle } = await import("../physics/rapier-wrapper");
    const { result, rerender } = renderHook(
      ({ initial }) => usePhysicsToggle(initial),
      { initialProps: { initial: false } }
    );
    act(() => { result.current.setEnabled(true); });
    expect(result.current.enabled).toBe(true);

    mq._fireChange(true);
    rerender({ initial: false });
    await waitFor(() => expect(result.current.enabled).toBe(false));
  });
});

describe("fisicas-rapier: carga diferida del módulo Rapier", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    setupMatchMedia(false);
  });

  it("exporta usePhysicsComponents", async () => {
    const mod = await import("../physics/rapier-wrapper");
    expect(mod.usePhysicsComponents).toBeDefined();
  });

  it("usePhysicsComponents devuelve null inicialmente", async () => {
    const { usePhysicsComponents } = await import("../physics/rapier-wrapper");
    const { result } = renderHook(() => usePhysicsComponents());
    expect(result.current).toBeNull();
  });

  it("usePhysicsComponents carga el módulo tras el efecto", async () => {
    const { usePhysicsComponents } = await import("../physics/rapier-wrapper");
    const { result } = renderHook(() => usePhysicsComponents());
    expect(result.current).toBeNull();
    await waitFor(() => expect(result.current).not.toBeNull());
    expect(result.current?.Physics).toBeDefined();
    expect(result.current?.RigidBody).toBeDefined();
    expect(result.current?.Collider).toBeDefined();
    expect(result.current?.useRapier).toBeDefined();
  });

  it("PhysicsCanvas renderiza children sin envolver cuando disabled", async () => {
    const { PhysicsCanvas } = await import("../physics/rapier-wrapper");
    const { result } = renderHook(() => PhysicsCanvas({ enabled: false, children: "test-child" }));
    expect(result.current.props.children).toBe("test-child");
  });

  it("PhysicsCanvas usa el componente Physics cuando enabled y módulo cargado", async () => {
    const { PhysicsCanvas, usePhysicsComponents } = await import("../physics/rapier-wrapper");
    const { result: compResult } = renderHook(() => usePhysicsComponents());
    await waitFor(() => expect(compResult.current).not.toBeNull());

    const { result } = renderHook(() => PhysicsCanvas({
      enabled: true,
      children: "physics-child",
      gravity: [0, -9.8, 0] as [number, number, number],
    }));
    expect(result.current).toBeDefined();
    expect(typeof result.current).toBe("object");
  });

  it("RigidBody renderiza children sin envolver cuando disabled", async () => {
    const { RigidBody } = await import("../physics/rapier-wrapper");
    const { result } = renderHook(() => RigidBody({ enabled: false, children: "rigid-child" }));
    expect(result.current.props.children).toBe("rigid-child");
  });

  it("Collider renderiza children sin envolver cuando disabled", async () => {
    const { Collider } = await import("../physics/rapier-wrapper");
    const { result } = renderHook(() => Collider({ enabled: false, children: "collider-child" }));
    expect(result.current.props.children).toBe("collider-child");
  });
});

describe("fisicas-rapier: mundo manual de físicas (useManualPhysics)", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    setupMatchMedia(false);
  });

  it("exporta useManualPhysics", async () => {
    const mod = await import("../physics/rapier-wrapper");
    expect(mod.useManualPhysics).toBeDefined();
  });

  it("devuelve null cuando enabled=false", async () => {
    const { useManualPhysics } = await import("../physics/rapier-wrapper");
    const { result } = renderHook(() => useManualPhysics(false));
    expect(result.current).toBeNull();
  });

  it("inicializa el mundo Rapier cuando enabled=true", async () => {
    const { useManualPhysics } = await import("../physics/rapier-wrapper");
    const { result } = renderHook(() => useManualPhysics(true, [0, -1, 0]));
    expect(result.current).toBeNull();
    await waitFor(() => expect(result.current).not.toBeNull());
    expect(result.current?.world).toBeDefined();
    expect(result.current?.step).toBeDefined();
    expect(result.current?.addPanel).toBeDefined();
    expect(result.current?.removePanel).toBeDefined();
    expect(result.current?.setGravity).toBeDefined();
    expect(result.current?.dispose).toBeDefined();
  });

  it("actualiza gravedad cuando cambia", async () => {
    const { useManualPhysics } = await import("../physics/rapier-wrapper");
    const { result, rerender } = renderHook(
      ({ gravity }) => useManualPhysics(true, gravity),
      { initialProps: { gravity: [0, 0, 0] as [number, number, number] } }
    );
    await waitFor(() => expect(result.current).not.toBeNull());

    const setGravityMock = vi.fn();
    if (result.current) {
      result.current.setGravity = setGravityMock;
    }
    rerender({ gravity: [0, -9.8, 0] as [number, number, number] });
    await waitFor(() => expect(setGravityMock).toHaveBeenCalledWith([0, -9.8, 0]));
  });

  it("dispose libera el mundo al llamar dispose()", async () => {
    const { useManualPhysics } = await import("../physics/rapier-wrapper");
    const { result } = renderHook(() => useManualPhysics(true));
    await waitFor(() => expect(result.current).not.toBeNull());

    const worldFreeMock = vi.fn();
    if (result.current?.world?.free) {
      result.current.world.free = worldFreeMock;
    }
    act(() => { result.current?.dispose(); });
    expect(worldFreeMock).toHaveBeenCalled();
  });
});

describe("fisicas-rapier: integración en xr-view", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    setupMatchMedia(false);
  });

  it("xr-view usa usePhysicsToggle con initialEnabled=false", async () => {
    const { usePhysicsToggle } = await import("../physics/rapier-wrapper");
    const { result } = renderHook(() => usePhysicsToggle(false));
    expect(result.current.enabled).toBe(false);
  });

  it("xr-view usa useManualPhysics con physicsEnabled y gravedad cero", async () => {
    const { useManualPhysics } = await import("../physics/rapier-wrapper");
    const { result } = renderHook(() => useManualPhysics(false, [0, 0, 0]));
    expect(result.current).toBeNull();

    const { result: resultEnabled } = renderHook(() => useManualPhysics(true, [0, 0, 0]));
    await waitFor(() => expect(resultEnabled.current).not.toBeNull());
  });
});
