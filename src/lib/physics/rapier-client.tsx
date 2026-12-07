"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";

type RapierPhysicsProps = {
  children: React.ReactNode;
  enabled: boolean;
  gravity?: [number, number, number];
  timeStep?: number;
  subSteps?: number;
};

const RapierPhysicsInner = dynamic<
  React.ComponentType<{
    children: React.ReactNode;
    gravity?: [number, number, number];
    timeStep?: number;
    subSteps?: number;
  }>
>(
  async () => {
    const mod = await import("@react-three/rapier");
    return mod.Physics;
  },
  { ssr: false, loading: () => null },
);

export function RapierPhysics({
  children,
  enabled,
  gravity = [0, 0, 0],
  timeStep = 1 / 60,
  subSteps = 2,
}: RapierPhysicsProps) {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!enabled || !mounted) {
    return <>{children}</>;
  }

  return (
    <RapierPhysicsInner gravity={gravity} timeStep={timeStep} subSteps={subSteps}>
      {children}
    </RapierPhysicsInner>
  );
}

export type RigidBodyType = "fixed" | "dynamic" | "kinematic";

type RapierRigidBodyProps = {
  children: React.ReactNode;
  type?: RigidBodyType;
  position?: [number, number, number];
  rotation?: [number, number, number];
  mass?: number;
  colliders?: React.ReactNode;
  enabled?: boolean;
};

const RigidBodyInner = dynamic<
  React.ComponentType<{
    children: React.ReactNode;
    type?: RigidBodyType;
    position?: [number, number, number];
    rotation?: [number, number, number];
    mass?: number;
    colliders?: React.ReactNode;
  }>
>(
  async () => {
    const mod = await import("@react-three/rapier");
    return mod.RigidBody;
  },
  { ssr: false, loading: () => null },
);

export function RapierRigidBody({
  children,
  type = "dynamic",
  position,
  rotation,
  mass,
  colliders,
  enabled = true,
}: RapierRigidBodyProps) {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!enabled || !mounted) {
    return <>{children}</>;
  }

  return (
    <RigidBodyInner type={type} position={position} rotation={rotation} mass={mass} colliders={colliders}>
      {children}
    </RigidBodyInner>
  );
}

type ColliderShape = "ball" | "cuboid" | "capsule" | "trimesh" | "heightfield";

type RapierColliderProps = {
  shape: ColliderShape;
  args?: number[];
  position?: [number, number, number];
  rotation?: [number, number, number];
  restitution?: number;
  friction?: number;
  density?: number;
  enabled?: boolean;
};

const ColliderInner = dynamic<
  React.ComponentType<{
    shape: ColliderShape;
    args?: number[];
    position?: [number, number, number];
    rotation?: [number, number, number];
    restitution?: number;
    friction?: number;
    density?: number;
  }>
>(
  async () => {
    const mod = await import("@react-three/rapier");
    return mod.Collider;
  },
  { ssr: false, loading: () => null },
);

export function RapierCollider({
  shape,
  args,
  position,
  rotation,
  restitution = 0.3,
  friction = 0.5,
  density = 1,
  enabled = true,
}: RapierColliderProps) {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!enabled || !mounted) {
    return null;
  }

  return (
    <ColliderInner
      shape={shape}
      args={args}
      position={position}
      rotation={rotation}
      restitution={restitution}
      friction={friction}
      density={density}
    />
  );
}

export function useRapier() {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted) {
    return {
      addBody: () => {},
      removeBody: () => {},
      addForce: () => {},
      setGravity: () => {},
    };
  }

  return dynamic(
    async () => {
      const mod = await import("@react-three/rapier");
      return mod.useRapier;
    },
    { ssr: false, loading: () => () => ({}) },
  ) as any;
}

export function isRapierAvailable(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return true;
  } catch {
    return false;
  }
}