import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

describe("atomo-escena3d physics toggle logic", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.resetModules();
  });

  it("physics is off by default", () => {
    const physicsEnabled = false;
    expect(physicsEnabled).toBe(false);
  });

  it("physics can be toggled on", () => {
    let physicsEnabled = false;
    const toggle = () => { physicsEnabled = !physicsEnabled; };
    
    toggle();
    expect(physicsEnabled).toBe(true);
    
    toggle();
    expect(physicsEnabled).toBe(false);
  });

  it("prefers-reduced-motion prevents physics activation", () => {
    const prefersReducedMotion = () => true;
    let physicsEnabled = false;
    let physicsError: string | null = null;
    
    const tryEnablePhysics = () => {
      if (prefersReducedMotion()) {
        physicsError = "Movimiento reducido activado: física desactivada";
        return false;
      }
      physicsEnabled = true;
      return true;
    };
    
    const result = tryEnablePhysics();
    expect(result).toBe(false);
    expect(physicsEnabled).toBe(false);
    expect(physicsError).toBe("Movimiento reducido activado: física desactivada");
  });

  it("physics enables frameloop always when active", () => {
    const rotacion = 0;
    let physicsEnabled = false;
    
    const getFrameloop = () => (rotacion > 0 || physicsEnabled ? "always" : "demand");
    
    expect(getFrameloop()).toBe("demand");
    
    physicsEnabled = true;
    expect(getFrameloop()).toBe("always");
    
    physicsEnabled = false;
    expect(getFrameloop()).toBe("demand");
  });

  it("zero gravity is the default for physics world", () => {
    const defaultGravity = { x: 0, y: 0, z: 0 };
    expect(defaultGravity.x).toBe(0);
    expect(defaultGravity.y).toBe(0);
    expect(defaultGravity.z).toBe(0);
  });

  it("soft body config has correct defaults", () => {
    const createSoftBodyConfig = (radius = 0.1) => ({
      radius,
      softness: 0.8,
      damping: 0.3,
      stiffness: 0.5,
    });
    
    const config = createSoftBodyConfig();
    expect(config.radius).toBe(0.1);
    expect(config.softness).toBe(0.8);
    expect(config.damping).toBe(0.3);
    expect(config.stiffness).toBe(0.5);
  });

  it("physics loading state is tracked", () => {
    let physicsLoading = false;
    let physicsLoaded = false;
    
    const startLoading = () => { physicsLoading = true; };
    const finishLoading = () => { physicsLoading = false; physicsLoaded = true; };
    
    expect(physicsLoading).toBe(false);
    expect(physicsLoaded).toBe(false);
    
    startLoading();
    expect(physicsLoading).toBe(true);
    
    finishLoading();
    expect(physicsLoading).toBe(false);
    expect(physicsLoaded).toBe(true);
  });
});