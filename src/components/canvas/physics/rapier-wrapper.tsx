"use client";

import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";

const RAPIER_IMPORT = "@react-three/rapier";
const RAPIER_COMPAT_IMPORT = "@dimforge/rapier3d-compat";

const PhysicsDynamic = dynamic(
  () => import(RAPIER_IMPORT).then((mod) => ({ default: mod })),
  { ssr: false, loading: () => null },
);

export type RapierComponents = {
  Physics: React.ComponentType<{ children: React.ReactNode; gravity?: [number, number, number]; timeStep?: number }>;
  RigidBody: React.ComponentType<{ children: React.ReactNode; type?: "fixed" | "dynamic" | "kinematic"; position?: [number, number, number]; rotation?: [number, number, number, number]; mass?: number; linearDamping?: number; angularDamping?: number }>;
  Collider: React.ComponentType<{ children?: React.ReactNode; shape?: "ball" | "cuboid" | "capsule" | "cylinder" | "cone" | "convexHull" | "trimesh"; args?: number[]; restitution?: number; friction?: number; mass?: number; isTrigger?: boolean }>;
  useRapier: () => { world: { gravity: { set: (x: number, y: number, z: number) => void } }; timeStep: number };
};

export type RapierCompat = typeof import("@dimforge/rapier3d-compat");

export interface ManualPhysicsWorld {
  world: any;
  step: (dt: number) => void;
  addPanel: (mesh: any, halfExtents: [number, number, number]) => any;
  removePanel: (body: any) => void;
  setGravity: (gravity: [number, number, number]) => void;
  dispose: () => void;
}

export function usePhysicsComponents(): RapierComponents | null {
  const [components, setComponents] = useState<RapierComponents | null>(null);

  useEffect(() => {
    let mounted = true;
    import(RAPIER_IMPORT).then((mod) => {
      if (mounted) {
        setComponents({
          Physics: mod.Physics,
          RigidBody: mod.RigidBody,
          Collider: mod.Collider,
          useRapier: mod.useRapier,
        });
      }
    });
    return () => {
      mounted = false;
    };
  }, []);

  return components;
}

export function useManualPhysics(enabled: boolean, gravity: [number, number, number] = [0, 0, 0]): ManualPhysicsWorld | null {
  const [world, setWorld] = useState<ManualPhysicsWorld | null>(null);
  const gravityRef = useRef(gravity);
  gravityRef.current = gravity;

  useEffect(() => {
    if (!enabled) return;
    let mounted = true;
    import(RAPIER_COMPAT_IMPORT).then(async (RAPIER) => {
      if (!mounted) return;
      await RAPIER.init();
      const physicsWorld = new RAPIER.World({ x: gravityRef.current[0], y: gravityRef.current[1], z: gravityRef.current[2] });
      const bodies = new Map<any, any>();

      const manualWorld: ManualPhysicsWorld = {
        world: physicsWorld,
        step: (dt: number) => {
          physicsWorld.step(dt);
        },
        addPanel: (mesh: any, halfExtents: [number, number, number]) => {
          const bodyDesc = RAPIER.RigidBodyDesc.dynamic()
            .setTranslation(mesh.position.x, mesh.position.y, mesh.position.z)
            .setRotation({ x: mesh.quaternion.x, y: mesh.quaternion.y, z: mesh.quaternion.z, w: mesh.quaternion.w });
          const body = physicsWorld.createRigidBody(bodyDesc);
          const colliderDesc = RAPIER.ColliderDesc.cuboid(halfExtents[0], halfExtents[1], halfExtents[2]);
          physicsWorld.createCollider(colliderDesc, body);
          bodies.set(mesh, body);
          return body;
        },
        removePanel: (body: any) => {
          physicsWorld.removeRigidBody(body);
        },
        setGravity: (g: [number, number, number]) => {
          gravityRef.current = g;
          physicsWorld.gravity = { x: g[0], y: g[1], z: g[2] };
        },
        dispose: () => {
          physicsWorld.free();
        },
      };
      if (mounted) setWorld(manualWorld);
    });
    return () => {
      mounted = false;
      if (world) world.dispose();
    };
  }, [enabled]);

  useEffect(() => {
    if (world) world.setGravity(gravityRef.current);
  }, [gravity, world]);

  return world;
}

export function usePhysicsToggle(initialEnabled = false): { enabled: boolean; setEnabled: (v: boolean) => void } {
  const [enabled, setEnabled] = useState(initialEnabled);
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReducedMotion(mq.matches);
    const handler = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener("change", handler);
    return () => mq.removeEventListener("change", handler);
  }, []);

  useEffect(() => {
    if (reducedMotion) setEnabled(false);
  }, [reducedMotion]);

  const setEnabledSafe = (v: boolean) => {
    if (reducedMotion) return;
    setEnabled(v);
  };

  return { enabled: reducedMotion ? false : enabled, setEnabled: setEnabledSafe };
}

export function PhysicsCanvas({
  enabled,
  children,
  gravity = [0, 0, 0],
  timeStep = 1 / 60,
}: {
  enabled: boolean;
  children: React.ReactNode;
  gravity?: [number, number, number];
  timeStep?: number;
}) {
  const components = usePhysicsComponents();

  if (!enabled || !components) {
    return <>{children}</>;
  }

  const { Physics } = components;
  return <Physics gravity={gravity} timeStep={timeStep}>{children}</Physics>;
}

export function RigidBody({
  enabled,
  children,
  type = "dynamic",
  ...props
}: {
  enabled: boolean;
  children: React.ReactNode;
  type?: "fixed" | "dynamic" | "kinematic";
  position?: [number, number, number];
  rotation?: [number, number, number, number];
  mass?: number;
  linearDamping?: number;
  angularDamping?: number;
}) {
  const components = usePhysicsComponents();

  if (!enabled || !components) {
    return <>{children}</>;
  }

  const { RigidBody: RB } = components;
  return <RB type={type} {...props}>{children}</RB>;
}

export function Collider({
  enabled,
  children,
  ...props
}: {
  enabled: boolean;
  children?: React.ReactNode;
  shape?: "ball" | "cuboid" | "capsule" | "cylinder" | "cone" | "convexHull" | "trimesh";
  args?: number[];
  restitution?: number;
  friction?: number;
  mass?: number;
  isTrigger?: boolean;
}) {
  const components = usePhysicsComponents();

  if (!enabled || !components) {
    return <>{children}</>;
  }

  const { Collider: Col } = components;
  return <Col {...props}>{children}</Col>;
}