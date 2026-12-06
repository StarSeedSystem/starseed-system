import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const mockRigidBodyDesc = vi.fn();
const mockColliderDesc = vi.fn();
const mockWorld = {
  createRigidBody: vi.fn(() => ({ id: "body-1" })),
  removeRigidBody: vi.fn(),
  step: vi.fn(),
  free: vi.fn(),
};
const mockRAPER = {
  World: vi.fn(() => mockWorld),
  RigidBodyDesc: mockRigidBodyDesc,
  ColliderDesc: mockColliderDesc,
  init: vi.fn().mockResolvedValue(undefined),
};
const mockPhysics = {
  Physics: vi.fn(() => "PhysicsComponent"),
};

vi.mock("@dimforge/rapier3d-compat", () => ({
  default: mockRAPER,
}));

vi.mock("@react-three/rapier", () => ({
  Physics: mockPhysics.Physics,
}));

import { createSoftBodyConfig, prefersReducedMotion } from "../rapier-physics";

describe("rapier-physics pure functions", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    mockRAPER.World.mockImplementation(() => mockWorld);
    mockRAPER.init.mockResolvedValue(undefined);
    
    global.window = {
      matchMedia: vi.fn().mockImplementation((query) => ({
        matches: false,
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })),
    } as unknown as Window & typeof globalThis;
  });

  afterEach(() => {
    vi.resetModules();
    delete (global as any).window;
  });

  describe("createSoftBodyConfig", () => {
    it("returns default soft body configuration", () => {
      const config = createSoftBodyConfig();
      expect(config).toEqual({
        radius: 0.1,
        softness: 0.8,
        damping: 0.3,
        stiffness: 0.5,
      });
    });

    it("allows custom radius", () => {
      const config = createSoftBodyConfig(0.5);
      expect(config.radius).toBe(0.5);
      expect(config.softness).toBe(0.8);
      expect(config.damping).toBe(0.3);
      expect(config.stiffness).toBe(0.5);
    });
  });

  describe("prefersReducedMotion", () => {
    it("returns false when window is not defined", () => {
      delete (global as any).window;
      expect(prefersReducedMotion()).toBe(false);
    });

    it("returns false when matchMedia is not available", () => {
      global.window = {} as unknown as Window & typeof globalThis;
      expect(prefersReducedMotion()).toBe(false);
    });

    it("returns false when prefers-reduced-motion is not set", () => {
      global.window = {
        matchMedia: vi.fn().mockImplementation((query) => ({
          matches: false,
          media: query,
          addEventListener: vi.fn(),
          removeEventListener: vi.fn(),
        })),
      } as unknown as Window & typeof globalThis;
      expect(prefersReducedMotion()).toBe(false);
    });

    it("returns true when prefers-reduced-motion is set to reduce", () => {
      global.window = {
        matchMedia: vi.fn().mockImplementation((query) => ({
          matches: true,
          media: query,
          addEventListener: vi.fn(),
          removeEventListener: vi.fn(),
        })),
      } as unknown as Window & typeof globalThis;
      expect(prefersReducedMotion()).toBe(true);
    });
  });
});