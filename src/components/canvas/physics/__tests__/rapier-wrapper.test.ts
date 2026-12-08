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

function setupMatchMedia(matches = false) {
  const mq = { matches, addEventListener: vi.fn(), removeEventListener: vi.fn() };
  vi.stubGlobal("matchMedia", () => mq);
  return mq;
}

describe("rapier-wrapper", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    setupMatchMedia(false);
  });

  it("exporta hooks y componentes", async () => {
    const mod = await import("../rapier-wrapper");
    expect(mod.usePhysicsComponents).toBeDefined();
    expect(mod.usePhysicsToggle).toBeDefined();
    expect(mod.PhysicsCanvas).toBeDefined();
    expect(mod.RigidBody).toBeDefined();
    expect(mod.Collider).toBeDefined();
  });

  it("usePhysicsToggle devuelve false por defecto", async () => {
    const { usePhysicsToggle } = await import("../rapier-wrapper");
    const { result } = renderHook(() => usePhysicsToggle());
    expect(result.current.enabled).toBe(false);
  });

  it("usePhysicsToggle respeta prefers-reduced-motion", async () => {
    const { usePhysicsToggle } = await import("../rapier-wrapper");
    setupMatchMedia(true);
    const { result } = renderHook(() => usePhysicsToggle(true));
    expect(result.current.enabled).toBe(false);
  });

  it("usePhysicsToggle permite habilitar cuando no hay reduced motion", async () => {
    const { usePhysicsToggle } = await import("../rapier-wrapper");
    setupMatchMedia(false);
    const { result } = renderHook(() => usePhysicsToggle());
    act(() => { result.current.setEnabled(true); });
    expect(result.current.enabled).toBe(true);
  });

  it("PhysicsCanvas renderiza children sin envolver cuando disabled", async () => {
    const { PhysicsCanvas } = await import("../rapier-wrapper");
    const { result } = renderHook(() => PhysicsCanvas({ enabled: false, children: "test" }));
    expect(result.current.props.children).toBe("test");
  });

  it("RigidBody renderiza children sin envolver cuando disabled", async () => {
    const { RigidBody } = await import("../rapier-wrapper");
    const { result } = renderHook(() => RigidBody({ enabled: false, children: "test" }));
    expect(result.current.props.children).toBe("test");
  });

  it("Collider renderiza children sin envolver cuando disabled", async () => {
    const { Collider } = await import("../rapier-wrapper");
    const { result } = renderHook(() => Collider({ enabled: false, children: "test" }));
    expect(result.current.props.children).toBe("test");
  });
});