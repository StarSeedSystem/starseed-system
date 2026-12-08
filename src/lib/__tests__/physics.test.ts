import { describe, it, expect, vi, afterEach } from "vitest";
import { cleanup } from "@testing-library/react";

import { PhysicsBody, addBody, removeBody, getPhysicsBody, stepPhysics, clearPhysicsState } from "@/lib/physics";

afterEach(() => {
  cleanup();
});

describe("Physics module - pure functions", () => {
  it("addBody adds a body to the collection", () => {
    const body: PhysicsBody = {
      id: "body1",
      type: "rigid",
      position: [0, 0, 0],
      isColliding: false,
    };
    addBody(body);
    const retrieved = getPhysicsBody("body1");
    expect(retrieved).toBeDefined();
    expect(retrieved?.id).toBe("body1");
    expect(retrieved?.type).toBe("rigid");
  });

  it("removeBody removes a body from the collection", () => {
    const body: PhysicsBody = {
      id: "body2",
      type: "soft",
      position: [1, 1, 1],
      isColliding: false,
    };
    addBody(body);
    removeBody("body2");
    const retrieved = getPhysicsBody("body2");
    expect(retrieved).toBeUndefined();
  });

  it("stepPhysics checks collisions between bodies at same position", () => {
    const bodyA: PhysicsBody = {
      id: "bodyA",
      type: "rigid",
      position: [0, 0, 0],
      isColliding: false,
    };
    const bodyB: PhysicsBody = {
      id: "bodyB",
      type: "rigid",
      position: [0, 0, 0],
      isColliding: false,
    };
    addBody(bodyA);
    addBody(bodyB);
    stepPhysics(0.016);
    expect(bodyA.isColliding).toBe(true);
    expect(bodyB.isColliding).toBe(true);
  });

  it("stepPhysics does not collide bodies that are far apart", () => {
    const bodyA: PhysicsBody = {
      id: "bodyA",
      type: "rigid",
      position: [0, 0, 0],
      isColliding: false,
    };
    const bodyB: PhysicsBody = {
      id: "bodyB",
      type: "rigid",
      position: [10, 10, 10], // far away
      isColliding: false,
    };
    addBody(bodyA);
    addBody(bodyB);
    stepPhysics(0.016);
    expect(bodyA.isColliding).toBe(false);
    expect(bodyB.isColliding).toBe(false);
  });

  it("clearPhysicsState clears all bodies", () => {
    const bodyA: PhysicsBody = {
      id: "bodyA",
      type: "rigid",
      position: [0, 0, 0],
      isColliding: false,
    };
    const bodyB: PhysicsBody = {
      id: "bodyB",
      type: "soft",
      position: [1, 1, 1],
      isColliding: false,
    };
    addBody(bodyA);
    addBody(bodyB);
    clearPhysicsState();
    expect(getPhysicsBody("bodyA")).toBeUndefined();
    expect(getPhysicsBody("bodyB")).toBeUndefined();
  });
});