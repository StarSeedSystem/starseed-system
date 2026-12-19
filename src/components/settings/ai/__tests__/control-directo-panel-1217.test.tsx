import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { ControlDirectoPanel } from "../control-directo-panel";

describe("ControlDirectoPanel", () => {
  it("debe renderizar el título del panel", () => {
    render(<ControlDirectoPanel />);
    expect(screen.getByText(/Control directo de Astraura/i)).toBeDefined();
  });

  it("debe mostrar las capas de control (reflejo, decisor, anclaje, planificador)", () => {
    render(<ControlDirectoPanel />);
    expect(screen.getByText(/Reflejo/i)).toBeDefined();
    expect(screen.getByText(/Decisor/i)).toBeDefined();
    expect(screen.getByText(/Anclaje/i)).toBeDefined();
    expect(screen.getByText(/Planificador/i)).toBeDefined();
  });
});
