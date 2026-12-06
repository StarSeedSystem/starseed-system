"use client";

import { useMemo, useRef } from "react";
import type { World, RigidBodyDesc, ColliderDesc } from "@dimforge/rapier3d-compat";

export interface PhysicsBody {
  id: string;
  type: "cuboid" | "ball" | "sphere" | "cylinder";
  position: [number, number, number];
  rotation?: [number, number, number];
  scale?: number;
  mass?: number;
  active?: boolean;
}

export interface PhysicsWorld {
  createBody: (body: PhysicsBody) => void;
  removeBody: (id: string) => void;
  step: (dt: number) => void;
  getPositions: () => Map<string, [number, number, number]>;
}

export function usePhysics(
  enabled: boolean,
  bodies: PhysicsBody[] = [],
): {
  worldRef: React.MutableRefObject<World | null>;
  bodyRefs: React.MutableRefObject<Map<string, number>>;
  step: (dt: number) => void;
} {
  const worldRef = useRef<World | null>(null);
  const bodyRefs = useRef<Map<string, number>>(new Map());

  const step = useMemo(() => {
    return (dt: number) => {
      if (!enabled || !worldRef.current) return;
      worldRef.current.timestep = dt;
      worldRef.current.step();
    };
  }, [enabled]);

  return { worldRef, bodyRefs, step };
}

export async function initPhysicsWorld(): Promise<World> {
  const RAPIER = await import("@dimforge/rapier3d-compat");
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  return world;
}

export function createRigidBodyDesc(
  type: PhysicsBody["type"],
  body: PhysicsBody,
): RigidBodyDesc | null {
  const RAPIER = require("@dimforge/rapier3d-compat");
  const mass = body.mass ?? 1;

  if (type === "cuboid") {
    const halfExtents = [body.scale ?? 1, body.scale ?? 1, body.scale ?? 1];
    const desc = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(...body.position)
      .setMass(mass);
    if (body.rotation) desc.setRotation(...body.rotation);
    return desc;
  }

  if (type === "ball" || type === "sphere") {
    const radius = body.scale ?? 1;
    const desc = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(...body.position)
      .setMass(mass);
    if (body.rotation) desc.setRotation(...body.rotation);
    return desc;
  }

  if (type === "cylinder") {
    const desc = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(...body.position)
      .setMass(mass);
    if (body.rotation) desc.setRotation(...body.rotation);
    return desc;
  }

  return null;
}

export function createColliderDesc(
  type: PhysicsBody["type"],
  body: PhysicsBody,
): ColliderDesc | null {
  const RAPIER = require("@dimforge/rapier3d-compat");
  const scale = body.scale ?? 1;

  if (type === "cuboid") {
    return RAPIER.ColliderDesc.cuboid(scale, scale, scale);
  }

  if (type === "ball" || type === "sphere") {
    return RAPIER.ColliderDesc.ball(scale);
  }

  if (type === "cylinder") {
    return RAPIER.ColliderDesc.cylinder(scale * 2);
  }

  return null;
}