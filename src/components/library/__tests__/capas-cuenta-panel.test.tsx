import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { CapasCuentaPanel } from "../capas-cuenta-panel";
import { AppearanceProvider } from "@/context/appearance-context";
import "@testing-library/jest-dom/vitest";

const renderWithAppearance = (ui: React.ReactElement) => {
  return render(<AppearanceProvider>{ui}</AppearanceProvider>);
};

describe("CapasCuentaPanel", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("muestra título del panel", () => {
    renderWithAppearance(<CapasCuentaPanel uid="user-123" />);

    expect(screen.getByText("Capas de mi cuenta")).toBeInTheDocument();
  });

  it("muestra mensaje cuando no hay capas", async () => {
    renderWithAppearance(<CapasCuentaPanel uid="user-123" />);

    expect(await screen.findByText(/No hay capas registradas/)).toBeInTheDocument();
  });
});