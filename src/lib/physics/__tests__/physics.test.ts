/* src/lib/physics/__tests__/physics.test.ts
 * Pruebas unitarias del envoltorio de física Rapier (ARS1205D2).
 * - Prueba del interruptor (enable/disable) y la configuración por defecto.
 */
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";

// Mock del módulo @react-three/rapier antes de importar
const mockPhysics = vi.fn();
const mockRigidBody = vi.fn();
const mockCollider = vi.fn();
const mockWorld = vi.fn().mockImplementation(() => ({
  step: vi.fn(),
  addBody: vi.fn(),
  addCollider: vi.fn(),
  clear: vi.fn(),
  removeBody: vi.fn(),
  removeCollider: vi.fn(),
  collisionPairs: vi.fn(() => []),
}));
const mockSphere = vi.fn(() => ({ mass: 1 }));
const mockCuboid = vi.fn(() => ({ mass: 1 }));
const mockCapsule = vi.fn(() => ({ mass: 1 }));
const mockVec3 = {
  fromArray: vi.fn((arr: Float32Array) => ({ x: arr[0], y: arr[1], z: arr[2] })),
  zero: vi.fn(() => ({ x: 0, y: 0, z: 0 })),
};

vi.mock("@react-three/rapier", () => ({
  __esModule: true,
  default: {
    Physics: mockPhysics,
    RigidBody: mockRigidBody,
    Collider: mockCollider,
    World: mockWorld,
    Sphere: mockSphere,
    Cuboid: mockCuboid,
    Capsule: mockCapsule,
    Vec3: mockVec3,
  },
}));

describe("módulo physics", () => {
  beforeEach(() => {
    vi.resetModules();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe("funciones de configuración - estado global", () => {
    it("getPhysicsConfig devuelve una copia del estado inicial con físicas deshabilitadas", async () => {
      const { getPhysicsConfig } = await import("../index");
      const config = getPhysicsConfig();
      expect(config.enabled).toBe(false);
      expect(config.gravity).toEqual([0, 0, 0]);
      expect(config.timeStep).toBe(1 / 60);
      expect(config.maxSubSteps).toBe(4);
    });

    it("setPhysicsConfig actualiza solo los campos proporcionados", async () => {
      const { setPhysicsConfig, getPhysicsConfig } = await import("../index");
      setPhysicsConfig({ enabled: true, gravity: [0, -9.8, 0] });
      const config = getPhysicsConfig();
      expect(config.enabled).toBe(true);
      expect(config.gravity).toEqual([0, -9.8, 0]);
      expect(config.maxSubSteps).toBe(4);
    });

    it("isPhysicsEnabled refleja el estado habilitado", async () => {
      const { isPhysicsEnabled, setPhysicsConfig } = await import("../index");
      expect(isPhysicsEnabled()).toBe(false);
      setPhysicsConfig({ enabled: true });
      expect(isPhysicsEnabled()).toBe(true);
      setPhysicsConfig({ enabled: false });
      expect(isPhysicsEnabled()).toBe(false);
    });

    it("gravity por defecto es cero [0, 0, 0]", async () => {
      const { getPhysicsConfig } = await import("../index");
      const config = getPhysicsConfig();
      expect(config.gravity).toEqual([0, 0, 0]);
    });
  });

  describe("carga diferida de Rapier", () => {
    it("loadRapier devuelve el módulo RAPIER con los exports esperados", async () => {
      const { loadRapier } = await import("../index");
      const rapier = await loadRapier();
      expect(rapier).toBeDefined();
      expect(rapier.default.Physics).toBeInstanceOf(Function);
      expect(rapier.default.RigidBody).toBeInstanceOf(Function);
      expect(rapier.default.Collider).toBeInstanceOf(Function);
      expect(rapier.default.World).toBeInstanceOf(Function);
    });
  });

  describe("tipos y interfaces exportados", () => {
    it("defaultPhysicsConfig tiene los valores correctos", async () => {
      const { defaultPhysicsConfig } = await import("../index");
      expect(defaultPhysicsConfig.enabled).toBe(false);
      expect(defaultPhysicsConfig.gravity).toEqual([0, 0, 0]);
      expect(defaultPhysicsConfig.timeStep).toBe(1 / 60);
      expect(defaultPhysicsConfig.maxSubSteps).toBe(4);
    });

    it("defaultSoftBodyOptions tiene los valores correctos", async () => {
      const { defaultSoftBodyOptions } = await import("../index");
      expect(defaultSoftBodyOptions.mass).toBe(1);
      expect(defaultSoftBodyOptions.linearDamping).toBe(0.5);
      expect(defaultSoftBodyOptions.angularDamping).toBe(0.5);
      expect(defaultSoftBodyOptions.restitution).toBe(0.1);
      expect(defaultSoftBodyOptions.friction).toBe(0.8);
    });
  });

  describe("PhysicsCanvas y SoftRigidBody existen", () => {
    it("PhysicsCanvas es una función", async () => {
      const { PhysicsCanvas } = await import("../index");
      expect(typeof PhysicsCanvas).toBe("function");
    });

    it("SoftRigidBody es una función", async () => {
      const { SoftRigidBody } = await import("../index");
      expect(typeof SoftRigidBody).toBe("function");
    });
  });

  describe("useReducedMotion hook", () => {
    it("useReducedMotion es una función", async () => {
      const { useReducedMotion } = await import("../index");
      expect(typeof useReducedMotion).toBe("function");
    });
  });
});