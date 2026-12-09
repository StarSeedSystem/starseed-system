/// <reference types="vitest" />
// @vitest-environment jsdom

import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { CapasCuentaPanel } from "../capas-cuenta-panel";

describe("CapasCuentaPanel", () => {
  it("debe renderizar el panel de capas", () => {
    render(<CapasCuentaPanel />);
    const title = screen.getByText("Capas de mi cuenta");
    expect(title).toBeDefined();
  });

  it("debe mostrar el texto descriptivo", () => {
    render(<CapasCuentaPanel />);
    const description = screen.getByText(/Árbol vivo de producción StarSeed/);
    expect(description).toBeDefined();
  });
});
