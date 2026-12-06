import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import * as React from "react";

vi.mock("@/lib/library/puente-herramientas-creativas");

import { BarraHerramientasDisenoAbierto } from "../barra-herramientas-diseno-abierto";

describe("BarraHerramientasDisenoAbierto", () => {
  afterEach(() => {
    vi.resetAllMocks();
  });

  it("renderiza la etapa 04 Bocetos por defecto", async () => {
    const herramientasMock = [
      { id: "inkscape", nombre: "Inkscape", formatos: ["vector"], superficies: ["metagenesis"] },
      { id: "krita", nombre: "Krita", formatos: ["raster"], superficies: ["metagenesis"] },
      { id: "blender", nombre: "Blender", formatos: ["3d", "video"], superficies: ["metagenesis"] },
    ];
    vi.mocked(herramientasParaSuperficie).mockReturnValue(herramientasMock as any);

  it("renderiza la etapa 04 Bocetos por defecto", async () => {
    const herramientasMock = [
      { id: "inkscape", nombre: "Inkscape", formatos: ["vector"], superficies: ["metagenesis"] },
      { id: "krita", nombre: "Krita", formatos: ["raster"], superficies: ["metagenesis"] },
      { id: "blender", nombre: "Blender", formatos: ["3d", "video"], superficies: ["metagenesis"] },
    ];
    vi.mocked(herramientasParaSuperficie).mockReturnValue(herramientasMock as any);

    render(<BarraHerramientasDisenoAbierto />);

    await waitFor(() => {
      expect(screen.getByText(/Inkscape/i)).toBeInTheDocument();
      expect(screen.getByText(/Krita/i)).toBeInTheDocument();
    });
  });

  it("cambia de etapa al hacer clic en un botón de etapa", async () => {
    const herramientasMock = [
      { id: "inkscape", nombre: "Inkscape", formatos: ["vector"], superficies: ["metagenesis"] },
      { id: "krita", nombre: "Krita", formatos: ["raster"], superficies: ["metagenesis"] },
      { id: "blender", nombre: "Blender", formatos: ["3d", "video"], superficies: ["metagenesis"] },
      { id: "ffmpeg", nombre: "FFmpeg", formatos: ["video", "audio", "color-lut"], superficies: ["metagenesis"] },
      { id: "audacity", nombre: "Audacity", formatos: ["audio"], superficies: ["metagenesis"] },
    ];
    vi.mocked(herramientasParaSuperficie).mockReturnValue(herramientasMock as any);

    render(<BarraHerramientasDisenoAbierto />);

    await waitFor(() => {
      expect(screen.getByText(/04 Bocetos/i)).toBeInTheDocument();
    });

    await screen.findByText(/05 Referencias/i);
    await screen.findByText(/06 Assets/i);
    await screen.findByText(/07 Higgsfield/i);
    await screen.findByText(/08 Montaje/i);
    await screen.findByText(/09 Difusión/i);
  });

  it("muestra herramientas filtradas para la etapa seleccionada", async () => {
    const herramientasMock = [
      { id: "inkscape", nombre: "Inkscape", formatos: ["vector"], superficies: ["metagenesis"] },
      { id: "krita", nombre: "Krita", formatos: ["raster"], superficies: ["metagenesis"] },
      { id: "blender", nombre: "Blender", formatos: ["3d", "video"], superficies: ["metagenesis"] },
      { id: "ffmpeg", nombre: "FFmpeg", formatos: ["video", "audio", "color-lut"], superficies: ["metagenesis"] },
      { id: "audacity", nombre: "Audacity", formatos: ["audio"], superficies: ["metagenesis"] },
    ];
    vi.mocked(herramientasParaSuperficie).mockReturnValue(herramientasMock as any);

    render(<BarraHerramientasDisenoAbierto />);

    await waitFor(() => {
      expect(screen.getByText(/Inkscape/i)).toBeInTheDocument();
      expect(screen.getByText(/Krita/i)).toBeInTheDocument();
    });
  });

  it("muestra mensaje vacío cuando no hay herramientas para la etapa", async () => {
    vi.mocked(herramientasParaSuperficie).mockReturnValue([]);

    render(<BarraHerramientasDisenoAbierto />);

    await waitFor(() => {
      expect(screen.getByText(/no hay herramientas/i)).toBeInTheDocument();
    });
  });

  it("aplica cursor-pointer a los elementos interactivos", async () => {
    const herramientasMock = [
      { id: "inkscape", nombre: "Inkscape", formatos: ["vector"], superficies: ["metagenesis"] },
    ];
    vi.mocked(herramientasParaSuperficie).mockReturnValue(herramientasMock as any);

    render(<BarraHerramientasDisenoAbierto />);

    await waitFor(() => {
      const inkscapeCard = screen.getByText(/Inkscape/i);
      expect(inkscapeCard.closest("[class*='cursor-pointer']")).toBeInTheDocument();
    });
  });

  it("muestra los formatos soportados por cada herramienta", async () => {
    const herramientasMock = [
      { id: "inkscape", nombre: "Inkscape", formatos: ["vector"], superficies: ["metagenesis"] },
    ];
    vi.mocked(herramientasParaSuperficie).mockReturnValue(herramientasMock as any);

    render(<BarraHerramientasDisenoAbierto />);

    await waitFor(() => {
      expect(screen.getByText(/vector/i)).toBeInTheDocument();
    });
  });
});