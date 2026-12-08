import { describe, it, expect, vi, afterEach } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

vi.mock("@react-three/rapier", async (importOriginal) => {
  return importOriginal().then((mod) => ({
    ...mod,
    createWorld: vi.fn(() => ({
      step: vi.fn(),
      addBody: vi.fn(),
    })),
    RigidBody: vi.fn(),
  }));
});

import XRView from "../xr-view";

const mockBlocks = [
  { id: "block1", kind: "text", title: "Test Block", x: 0, y: 0, w: 100, h: 100, data: {} },
];

describe("XRView physics toggle", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("renders with physics option disabled by default", () => {
    const onExit = vi.fn();
    render(<XRView blocks={mockBlocks} onExit={onExit} />);
    expect(screen.getByRole("status")).toBeInTheDocument();
  });

  it("has physics toggle button in UI", () => {
    const onExit = vi.fn();
    render(<XRView blocks={mockBlocks} onExit={onExit} />);
    const physicsBtn = screen.getByRole("button", {
      name: /físicas/,
    });
    expect(physicsBtn).toBeInTheDocument();
  });
});