import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { CapasCuentaPanel } from "../capas-cuenta-panel";

describe("CapasCuentaPanel", () => {
  it("debería renderizar el título del panel", () => {
    render(<CapasCuentaPanel />);
    expect(screen.getByText(/Capas de mi cuenta/i)).toBeDefined();
  });
});
