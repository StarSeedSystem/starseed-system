// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppearanceProvider } from "@/context/appearance-context";

function setupMatchMedia(matches = false) {
  const mq = { matches, addEventListener: vi.fn(), removeEventListener: vi.fn() };
  vi.stubGlobal("matchMedia", () => mq);
  return mq;
}

setupMatchMedia(false);

import type { CanvasBlock } from "@/lib/canvas/canvas";
import XRView from "../xr-view";

const mockBlocks: CanvasBlock[] = [
  { id: "block-1", kind: "text", x: 0, y: 0, w: 4, h: 2, title: "Bloque 1", data: { text: "Hola" } },
];

function renderWithProviders(ui: React.ReactElement) {
  return render(<AppearanceProvider>{ui}</AppearanceProvider>);
}

describe("XRView · basic", () => {
  const onExit = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    cleanup();
  });

  afterEach(() => {
    cleanup();
  });

  it("renderiza sin errors", () => {
    const { container } = renderWithProviders(<XRView blocks={mockBlocks} onExit={onExit} />);
    expect(container.querySelector("div")).not.toBeNull();
  });

  it("muestra el texto del lienzo inmersivo", () => {
    const { container } = renderWithProviders(<XRView blocks={mockBlocks} onExit={onExit} />);
    expect(container.innerHTML).toContain("Lienzo inmersivo (WebXR)");
  });
});