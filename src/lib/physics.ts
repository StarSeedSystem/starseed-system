"use client";

import { useEffect, useState } from "react";

export interface PhysicsBody {
  id: string;
  type: "rigid" | "soft";
  position: [number, number, number];
  rotation?: [number, number, number];
  scale?: [number, number, number];
  mass?: number;
  restitution?: number;
  friction?: number;
  isColliding: boolean;
}

const bodies: Map<string, PhysicsBody> = new Map();

export function useReducedMotion(): boolean {
  const [matches, setMatches] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setMatches(mq.matches);
    const listener = () => setMatches(mq.matches);
    mq.addEventListener("change", listener);
    return () => mq.removeEventListener("change", listener);
  }, []);

  return matches;
}

export function addBody(body: PhysicsBody): void {
  bodies.set(body.id, { ...body, isColliding: false });
}

export function removeBody(id: string): void {
  bodies.delete(id);
}

export function getPhysicsBody(id: string): PhysicsBody | undefined {
  return bodies.get(id);
}

export function stepPhysics(dt: number): void {
  checkCollisions();
}

function checkCollisions(): void {
  const bodyArray = Array.from(bodies.values());
  for (let i = 0; i < bodyArray.length; i++) {
    for (let j = i + 1; j < bodyArray.length; j++) {
      const a = bodyArray[i];
      const b = bodyArray[j];
      if (checkCollision(a, b)) {
        a.isColliding = true;
        b.isColliding = true;
      }
    }
  }
}

function checkCollision(a: PhysicsBody, b: PhysicsBody): boolean {
  const [ax, ay, az] = a.position;
  const [bx, by, bz] = b.position;
  const dist = Math.sqrt((ax - bx) ** 2 + (ay - by) ** 2 + (az - bz) ** 2);
  const radii = ((a as any).radius ?? 0.5) + ((b as any).radius ?? 0.5);
  return dist < radii;
}

export function clearPhysicsState(): void {
  bodies.clear();
}