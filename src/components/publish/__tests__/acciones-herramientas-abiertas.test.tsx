import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AppearanceProvider } from "../../../../context/appearance-context";
import AccionesHerramientasAbiertas from "../acciones-herramientas-abiertas";
import { herramientasParaSuperficie } from "@/lib/library/puente-herramientas-creativas";

describe("AccionesHerramientasAbiertas", () => {
  it("renders correctly with herramientasParaSuperficie('lienzo-universal')", () => {
    const mockOnSeleccionarHerramienta = vi.fn();
    render(
      <AccionesHerramientasAbiertas
        superficie="lienzo-universal"
        onSeleccionarHerramienta={mockOnSeleccionarHerramienta}
      />
    );

    const herramientas = herramientasParaSuperficie("lienzo-universal");
    herramientas.forEach((herramienta) => {
      expect(screen.getByText(herramienta.nombre)).toBeInTheDocument();
    });
  });

  it("calls onSeleccionarHerramienta with correct id when a button is clicked", () => {
    const mockOnSeleccionarHerramienta = vi.fn();
    render(
      <AccionesHerramientasAbiertas
        superficie="lienzo-universal"
        onSeleccionarHerramienta={mockOnSeleccionarHerramienta}
      />
    );

    const herramientas = herramientasParaSuperficie("lienzo-universal");
    herramientas.forEach((herramienta) => {
      const button = screen.getByText(herramienta.nombre);
      fireEvent.click(button);
      expect(mockOnSeleccionarHerramienta).toHaveBeenCalledWith(herramienta.id);
    });
  });

  it("organizes tools into categories", () => {
render(
  <AppearanceProvider>
    <AccionesHerramientasAbiertas
      superficie="lienzo-universal"
      onSeleccionarHerramienta={mockOnSeleccionarHerramienta}
    />
  </AppearanceProvider>
);

    const categories = ["Vector", "Raster", "Video", "Audio", "Pizarra", "3D"];
    categories.forEach((category) => {
      expect(screen.getByText(category)).toBeInTheDocument();
    });
  });
});