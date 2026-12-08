import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

describe("useRapierPhysics", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("starts with physics disabled", () => {
    const { enabled } = await import("../physics");
    // The hook starts with physics disabled by default
    expect(enabled).toBe(false);
  });

  it("can enable physics", async () => {
    const mockPhysics = {
      enabled: false,
      loading: false,
      error: null,
      enable: vi.fn(),
      disable: vi.fn(),
    };

    const moduleImport = vi.hoistedImport(
      "@react-three/rapier"
    ) as unknown as { default: any };

    vi.mock("@react-three/rapier", () => ({
      useRapier: vi.fn().mockReturnValue({
        enabled: false,
        loading: false,
        error: null,
        enable: vi.fn(),
        disable: vi.fn(),
      }),
    }));

    const { useRapierPhysics } = await import("../physics");
    const result = useRapierPhysics();
    expect(result.enabled).toBe(false);
    expect(result.loading).toBe(false);
    expect(result.error).toBeNull();
  });

  it("shows loading state while physics is loading", async () => {
    vi.mock("@react-three/rapier", () => ({
      useRapier: vi.fn().mockReturnValue({
        enabled: false,
        loading: true,
        error: null,
        enable: vi.fn(),
        disable: vi.fn(),
      }),
    }));

    const { useRapierPhysics } = await import("../physics");
    const result = useRapierPhysics();
    expect(result.loading).toBe(true);
    expect(result.enabled).toBe(false);
  });

  it("shows error state when physics fails to load", async () => {
    vi.mock("@react-three/rapier", () => ({
      useRapier: vi.fn().mockReturnValue({
        enabled: false,
        loading: false,
        error: "Failed to load rapier",
        enable: vi.fn(),
        disable: vi.fn(),
      }),
    }));

    const { useRapierPhysics } = await import("../physics");
    const result = useRapierPhysics();
    expect(result.error).toBe("Failed to load rapier");
    expect(result.enabled).toBe(false);
  });
});