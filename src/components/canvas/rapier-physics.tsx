"use client";

import { useEffect, useRef, useState } from "react";

export interface RapierPhysicsOptions {
  gravity?: { x: number; y: number; z: number };
  timestep?: number;
  substeps?: number;
}

export interface RapierPhysicsApi {
  world: any;
  RigidBodyDesc: any;
  ColliderDesc: any;
  addBody: (body: any) => any;
  removeBody: (body: any) => void;
  step: () => void;
}

let rapierModulePromise: Promise<any> | null = null;

async function loadRapierModule() {
  if (rapierModulePromise) return rapierModulePromise;
  
  rapierModulePromise = (async () => {
    const [{ default: RAPIER }, { Physics }] = await Promise.all([
      import("@dimforge/rapier3d-compat"),
      import("@react-three/rapier"),
    ]);
    await RAPIER.init();
    return { RAPIER, Physics };
  })();
  
  return rapierModulePromise;
}

export function useRapierPhysics(options: RapierPhysicsOptions = {}) {
  const [physics, setPhysics] = useState<RapierPhysicsApi | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const worldRef = useRef<any>(null);
  const bodiesRef = useRef<Map<string, any>>(new Map());
  const animationFrameRef = useRef<number | null>(null);
  const lastTimeRef = useRef<number>(0);
  const accumRef = useRef<number>(0);
  const { gravity = { x: 0, y: 0, z: 0 }, timestep = 1 / 60, substeps = 4 } = options;

  const initialize = async () => {
    if (physics || loading) return;
    setLoading(true);
    setError(null);
    
    try {
      const { RAPIER, Physics } = await loadRapierModule();
      
      const world = new RAPIER.World(gravity);
      worldRef.current = world;
      
      const api: RapierPhysicsApi = {
        world,
        RigidBodyDesc: RAPIER.RigidBodyDesc,
        ColliderDesc: RAPIER.ColliderDesc,
        addBody: (desc: any) => {
          const body = world.createRigidBody(desc);
          return body;
        },
        removeBody: (body: any) => {
          world.removeRigidBody(body);
        },
        step: () => {
          world.step();
        },
      };
      
      setPhysics(api);
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Error al cargar Rapier";
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  const dispose = () => {
    if (animationFrameRef.current !== null) {
      cancelAnimationFrame(animationFrameRef.current);
      animationFrameRef.current = null;
    }
    if (worldRef.current) {
      worldRef.current.free();
      worldRef.current = null;
    }
    bodiesRef.current.clear();
    setPhysics(null);
  };

  useEffect(() => {
    return () => dispose();
  }, []);

  const stepSimulation = (deltaTime: number) => {
    if (!worldRef.current) return;
    
    accumRef.current += deltaTime;
    while (accumRef.current >= timestep) {
      worldRef.current.step(timestep, substeps);
      accumRef.current -= timestep;
    }
  };

  return {
    physics,
    loading,
    error,
    initialize,
    dispose,
    stepSimulation,
    world: worldRef.current,
    bodies: bodiesRef.current,
  };
}

export function createSoftBodyConfig(radius: number = 0.1) {
  return {
    radius,
    softness: 0.8,
    damping: 0.3,
    stiffness: 0.5,
  };
}

export function prefersReducedMotion(): boolean {
  if (typeof window === "undefined") return false;
  if (typeof window.matchMedia !== "function") return false;
  try {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}