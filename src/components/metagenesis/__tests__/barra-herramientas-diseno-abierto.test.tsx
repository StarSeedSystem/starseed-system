import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";

const ETAPAS = [
  "04 Bocetos",
  "05 Referencias",
  "06 Assets",
  "07 Higgsfield",
  "08 Montaje",
  "09 Difusión",
] as const;

vi.mock("@/lib/library/puente-herramientas-creativas", () => ({
  herramientasParaSuperficie: vi.fn((superficie: string) => {
    const todas = [
      { id: "inkscape", nombre: "Inkscape", formatos: ["vector"], superficies: ["metagenesis"] },
      { id: "penpot", nombre: "Penpot", formatos: ["vector", "pizarra"], superficies: ["metagenesis"] },
      { id: "krita", nombre: "Krita", formatos: ["raster"], superficies: ["metagenesis"] },
      { id: "blender", nombre: "Blender", formatos: ["3d", "video"], superficies: ["metagenesis"] },
      { id: "kdenlive", nombre: "Kdenlive", formatos: ["video", "timeline"], superficies: ["metagenesis"] },
      { id: "olive", nombre: "Olive", formatos: ["video"], superficies: ["metagenesis"] },
      { id: "natron", nombre: "Natron", formatos: ["video"], superficies: ["metagenesis"] },
      { id: "opentimelineio", nombre: "OpenTimelineIO", formatos: ["timeline"], superficies: ["metagenesis"] },
      { id: "hyperframes", nombre: "HyperFrames", formatos: ["video", "timeline"], superficies: ["metagenesis"] },
      { id: "ffmpeg", nombre: "FFmpeg", formatos: ["video", "audio", "color-lut"], superficies: ["metagenesis"] },
      { id: "audacity", nombre: "Audacity", formatos: ["audio"], superficies: ["metagenesis"] },
      { id: "tldraw", nombre: "tldraw", formatos: ["pizarra"], superficies: ["metagenesis"] },
      { id: "excalidraw", nombre: "Excalidraw", formatos: ["pizarra"], superficies: ["metagenesis"] },
    ];
    return todas.filter((h) => h.superficies.includes(superficie));
  }),
}));

import { BarraHerramientasDisenoAbierto } from "../barra-herramientas-diseno-abierto";

describe("BarraHerramientasDisenoAbierto", () => {
  it("renderiza el selector de etapa con las 6 opciones", () => {
    render(<BarraHerramientasDisenoAbierto />);
    const select = screen.getByRole("combobox");
    expect(select).toBeInTheDocument();
    ETAPAS.forEach((etapa) => {
      expect(screen.getByRole("option", { name: etapa })).toBeInTheDocument();
    });
  });

  it("muestra '04 Bocetos' seleccionada por defecto", () => {
    render(<BarraHerramientasDisenoAbierto />);
    const select = screen.getByRole("combobox");
    expect(select).toHaveValue("04 Bocetos");
  });

  it("al cambiar la etapa, muestra las herramientas correspondientes", () => {
    render(<BarraHerramientasDisenoAbierto />);
    const select = screen.getByRole("combobox");
    fireEvent.change(select, { target: { value: "05 Referencias" } });
    expect(screen.getByText("Excalidraw")).toBeInTheDocument();
    expect(screen.getByText("tldraw")).toBeInTheDocument();
    expect(screen.getByText("Penpot")).toBeInTheDocument();
  });

  it("cada herramienta tiene enlace a la Biblioteca con query correcto", () => {
    render(<BarraHerramientasDisenoAbierto />);
    const select = screen.getByRole("combobox");
    fireEvent.change(select, { target: { value: "04 Bocetos" } });
    const linkInkscape = screen.getByRole("link", { name: /Inkscape/i });
    expect(linkInkscape).toHaveAttribute("href", "/library?q=inkscape");
  });

  it("cada herramienta tiene enlace a la carpeta de producción", () => {
    render(<BarraHerramientasDisenoAbierto />);
    const select = screen.getByRole("combobox");
    fireEvent.change(select, { target: { value: "04 Bocetos" } });
    const linkProd = screen.getByRole("link", { name: /carpeta de producción/i });
    expect(linkProd).toHaveAttribute("href", expect.stringContaining("/produccion/"));
  });

  it("los botones y enlaces tienen cursor-pointer", () => {
    render(<BarraHerramientasDisenoAbierto />);
    const select = screen.getByRole("combobox");
    expect(select).toHaveClass("cursor-pointer");
    const links = screen.getAllByRole("link");
    links.forEach((link) => {
      expect(link).toHaveClass("cursor-pointer");
    });
  });

  it("etapa 06 Assets muestra Blender y Krita", () => {
    render(<BarraHerramientasDisenoAbierto />);
    const select = screen.getByRole("combobox");
    fireEvent.change(select, { target: { value: "06 Assets" } });
    expect(screen.getByText("Blender")).toBeInTheDocument();
    expect(screen.getByText("Krita")).toBeInTheDocument();
  });

  it("etapa 07 Higgsfield muestra herramientas de video", () => {
    render(<BarraHerramientasDisenoAbierto />);
    const select = screen.getByRole("combobox");
    fireEvent.change(select, { target: { value: "07 Higgsfield" } });
    expect(screen.getByText("Kdenlive")).toBeInTheDocument();
    expect(screen.getByText("Olive")).toBeInTheDocument();
    expect(screen.getByText("Natron")).toBeInTheDocument();
    expect(screen.getByText("HyperFrames")).toBeInTheDocument();
    expect(screen.getByText("FFmpeg")).toBeInTheDocument();
  });

  it("etapa 08 Montaje muestra herramientas de timeline", () => {
    render(<BarraHerramientasDisenoAbierto />);
    const select = screen.getByRole("combobox");
    fireEvent.change(select, { target: { value: "08 Montaje" } });
    expect(screen.getByText("OpenTimelineIO")).toBeInTheDocument();
    expect(screen.getByText("Kdenlive")).toBeInTheDocument();
    expect(screen.getByText("HyperFrames")).toBeInTheDocument();
  });

  it("etapa 09 Difusión muestra herramientas de audio y video", () => {
    render(<BarraHerramientasDisenoAbierto />);
    const select = screen.getByRole("combobox");
    fireEvent.change(select, { target: { value: "09 Difusión" } });
    expect(screen.getByText("FFmpeg")).toBeInTheDocument();
    expect(screen.getByText("Audacity")).toBeInTheDocument();
  });

  it("consume herramientasParaSuperficie con 'metagenesis'", async () => {
    const { herramientasParaSuperficie } = vi.mocked(await import("@/lib/library/puente-herramientas-creativas"));
    render(<BarraHerramientasDisenoAbierto />);
    expect(herramientasParaSuperficie).toHaveBeenCalledWith("metagenesis");
  });
});