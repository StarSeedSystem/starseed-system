/* src/lib/physics/index.ts
 * Protomolécula · Envoltorio de física Rapier (carga diferida, sin SSR).
 * - Físicas OFF por defecto: nada se carga hasta que el usuario lo activa.
 * - Cuando se activa: se descarga el WASM de @react-three/rapier, se crean
 *   cuerpos rígidos suaves para los nodos y gravedad cero por omisión.
 * - Respeta prefers-reduced-motion: si el usuario lo ha pedido, se desactiva
 *   la animación del motor físico.
 * Todo el código es puro (sin efectos secundarios en el módulo); la carga
 * real sucede en hooks/componentes que viven en el cliente.
 */
"use client";

import { useEffect, useState } from "react";
import { Canvas } from "@react-three/fiber";

export interface PhysicsConfig {
  enabled: boolean;
  gravity: [number, number, number];
  timeStep: number;
  maxSubSteps: number;
}

export const defaultPhysicsConfig: PhysicsConfig = {
  enabled: false,
  gravity: [0, 0, 0],
  timeStep: 1 / 60,
  maxSubSteps: 4,
};

let physicsConfig: PhysicsConfig = { ...defaultPhysicsConfig };

export function getPhysicsConfig(): PhysicsConfig {
  return { ...physicsConfig };
}

export function setPhysicsConfig(config: Partial<PhysicsConfig>) {
  physicsConfig = { ...physicsConfig, ...config };
}

export function isPhysicsEnabled(): boolean {
  return physicsConfig.enabled;
}

export async function loadRapier(): Promise<typeof import("@react-three/rapier")> {
  // Dynamic import only happens when the user has enabled physics
  // This is a client-only operation; server components won't call this
  const RAPIER = await import("@react-three/rapier");
  return RAPIER;
}

interface UsePhysicsOptions {
  config?: Partial<PhysicsConfig>;
}

export function usePhysics(options: UsePhysicsOptions = {}) {
  const [isLoaded, setIsLoaded] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const config = { ...defaultPhysicsConfig, ...options.config };

  const load = async () => {
    if (isLoaded || isLoading) return;
    setIsLoading(true);
    setError(null);
    try {
      await loadRapier();
      setIsLoaded(true);
    } catch (err) {
      setError(err instanceof Error ? err : new Error("Failed to load Rapier"));
    } finally {
      setIsLoading(false);
    }
  };

  const enable = async () => {
    setPhysicsConfig({ enabled: true, ...config });
    await load();
  };

  const disable = () => {
    setPhysicsConfig({ enabled: false });
  };

  return {
    isLoaded,
    isLoading,
    error,
    enable,
    disable,
    config,
  };
}

export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const apply = () => setReduced(mq.matches);
    apply();
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, []);

  return reduced;
}

export interface SoftBodyOptions {
  mass: number;
  linearDamping?: number;
  angularDamping?: number;
  restitution?: number;
  friction?: number;
}

export const defaultSoftBodyOptions: SoftBodyOptions = {
  mass: 1,
  linearDamping: 0.5,
  angularDamping: 0.5,
  restitution: 0.1,
  friction: 0.8,
};

interface PhysicsCanvasProps {
  children: React.ReactNode;
  config?: Partial<PhysicsConfig>;
  onCollision?: (a: string, b: string) => void;
}

export function PhysicsCanvas({ children, config = {} }: PhysicsCanvasProps) {
  const reduced = useReducedMotion();
  const mergedConfig = { ...defaultPhysicsConfig, ...config, enabled: physicsConfig.enabled };

  if (!physicsConfig.enabled) {
    return <Canvas frameloop={reduced ? "demand" : "always"}>{children}</Canvas>;
  }

  const [RAPIER, setRAPIER] = useState<typeof import("@react-three/rapier") | null>(null);

  useEffect(() => {
    if (physicsConfig.enabled && !RAPIER) {
      loadRapier()
        .then(setRAPIER)
        .catch(console.error);
    }
  }, [physicsConfig.enabled]);

  if (!RAPIER) {
    return <Canvas frameloop={reduced ? "demand" : "always"}>{children}</Canvas>;
  }

  const { Physics, RigidBody, Collider } = RAPIER;

  return (
    <Canvas frameloop={reduced ? "demand" : "always"}>
      <Physics gravity={mergedConfig.gravity as [number, number, number]}>
        {children}
      </Physics>
    </Canvas>
  );
}

export interface SoftRigidBodyProps {
  children: React.ReactNode;
  position: [number, number, number];
  mass?: number;
  shape?: "sphere" | "cuboid" | "capsule";
  linearDamping?: number;
  angularDamping?: number;
}

export function SoftRigidBody({
  children,
  position,
  mass = 1,
  shape = "sphere",
  linearDamping = 0.5,
  angularDamping = 0.5,
}: SoftRigidBodyProps) {
  const [rapier, setRapier] = useState<typeof import("@react-three/rapier") | null>(null);
  const enabled = physicsConfig.enabled;

  useEffect(() => {
    if (enabled && !rapier) {
      loadRapier()
        .then(setRapier)
        .catch(console.error);
    }
  }, [enabled]);

  if (!enabled || !rapier) {
    return (
      <group position={position}>
        {children}
      </group>
    );
  }

  const { RigidBody, Collider } = rapier;

  return (
    <RigidBody
      type="dynamic"
      position={position}
      linearDamping={linearDamping}
      angularDamping={angularDamping}
      friction={0.8}
      restitution={0.1}
    >
      <Collider shape={shape} mass={mass} />
      {children}
    </RigidBody>
  );
}

export default {
  usePhysics,
  useReducedMotion,
  getPhysicsConfig,
  setPhysicsConfig,
  isPhysicsEnabled,
  loadRapier,
  PhysicsCanvas,
  SoftRigidBody,
};