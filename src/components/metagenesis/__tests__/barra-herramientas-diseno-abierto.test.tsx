import { describe, it, expect } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { BarraHerramientasDisenoAbierto } from "../barra-herramientas-diseno-abierto";

describe("BarraHerramientasDisenoAbierto", () => {
  const ETAPAS = [
    "04 Bocetos",
    "05 Referencias",
    "06 Assets",
    "07 Higgsfield",
    "08 Montaje",
    "09 Difusión",
  ] as const;

  it("renderiza el selector de etapas con las seis opciones", () => {
    render(<BarraHerramientasDisenoAbierto />);

    for (const etapa of ETAPAS) {
      expect(screen.getByRole("button", { name: etapa })).toBeInTheDocument();
    }
  });

  it("muestra '04 Bocetos' seleccionada por defecto", () => {
    render(<BarraHerramientasDisenoAbierto />);

    const botonBocetos = screen.getByRole("button", { name: "04 Bocetos" });
    expect(botonBocetos).toHaveAttribute("aria-pressed", "true");
  });

  it("cambia la etapa seleccionada al hacer clic en otro botón", () => {
    render(<BarraHerramientasDisenoAbierto />);

    const botonReferencias = screen.getByRole("button", { name: "05 Referencias" });
    fireEvent.click(botonReferencias);

    expect(botonReferencias).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "04 Bocetos" })).toHaveAttribute("aria-pressed", "false");
  });

  it("muestra herramientas para la etapa '04 Bocetos' (vector: Inkscape)", () => {
    render(<BarraHerramientasDisenoAbierto />);

    const enlaceInkscape = screen.getByRole("link", { name: /Inkscape/i });
    expect(enlaceInkscape).toHaveAttribute("href", "/library?q=inkscape");
    expect(enlaceInkscape).toHaveAttribute("target", "_blank");
    expect(enlaceInkscape).toHaveClass("cursor-pointer");
  });

  it("muestra herramientas para la etapa '05 Referencias' (pizarra: Excalidraw, tldraw)", () => {
    render(<BarraHerramientasDisenoAbierto />);

    fireEvent.click(screen.getByRole("button", { name: "05 Referencias" }));

    expect(screen.getByRole("link", { name: /Excalidraw/i })).toHaveAttribute("href", "/library?q=excalidraw");
    expect(screen.getByRole("link", { name: /tldraw/i })).toHaveAttribute("href", "/library?q=tldraw");
  });

  it("muestra herramientas para la etapa '06 Assets' (3d: Blender, raster: Krita)", () => {
    render(<BarraHerramientasDisenoAbierto />);

    fireEvent.click(screen.getByRole("button", { name: "06 Assets" }));

    expect(screen.getByRole("link", { name: /Blender/i })).toHaveAttribute("href", "/library?q=blender");
    expect(screen.getByRole("link", { name: /Krita/i })).toHaveAttribute("href", "/library?q=krita");
  });

  it("muestra herramientas para la etapa '07 Higgsfield' (video: HyperFrames, FFmpeg)", () => {
    render(<BarraHerramientasDisenoAbierto />);

    fireEvent.click(screen.getByRole("button", { name: "07 Higgsfield" }));

    expect(screen.getByRole("link", { name: /HyperFrames/i })).toHaveAttribute("href", "/library?q=hyperframes");
    expect(screen.getByRole("link", { name: /FFmpeg/i })).toHaveAttribute("href", "/library?q=ffmpeg");
  });

  it("muestra herramientas para la etapa '08 Montaje' (video/timeline: Kdenlive, Olive, Natron, OpenTimelineIO)", () => {
    render(<BarraHerramientasDisenoAbierto />);

    fireEvent.click(screen.getByRole("button", { name: "08 Montaje" }));

    expect(screen.getByRole("link", { name: /Kdenlive/i })).toHaveAttribute("href", "/library?q=kdenlive");
    expect(screen.getByRole("link", { name: /Olive/i })).toHaveAttribute("href", "/library?q=olive");
    expect(screen.getByRole("link", { name: /Natron/i })).toHaveAttribute("href", "/library?q=natron");
    expect(screen.getByRole("link", { name: /OpenTimelineIO/i })).toHaveAttribute("href", "/library?q=opentimelineio");
  });

  it("muestra herramientas para la etapa '09 Difusión' (video/audio/color-lut: FFmpeg, Audacity)", () => {
    render(<BarraHerramientasDisenoAbierto />);

    fireEvent.click(screen.getByRole("button", { name: "09 Difusión" }));

    expect(screen.getByRole("link", { name: /FFmpeg/i })).toHaveAttribute("href", "/library?q=ffmpeg");
    expect(screen.getByRole("link", { name: /Audacity/i })).toHaveAttribute("href", "/library?q=audacity");
  });

  it("cada herramienta tiene enlace a la carpeta de producción", () => {
    render(<BarraHerramientasDisenoAbierto />);

    const enlaceInkscape = screen.getByRole("link", { name: /Inkscape/i });
    expect(enlaceInkscape).toHaveAttribute("href", expect.stringContaining("/library?q=inkscape"));

    const enlaceProduccion = screen.getByRole("link", { name: /carpeta de producción/i });
    expect(enlaceProduccion).toHaveAttribute("target", "_blank");
    expect(enlaceProduccion).toHaveClass("cursor-pointer");
  });

  it("los botones de etapa tienen cursor-pointer", () => {
    render(<BarraHerramientasDisenoAbierto />);

    for (const etapa of ETAPAS) {
      const boton = screen.getByRole("button", { name: etapa });
      expect(boton).toHaveClass("cursor-pointer");
    }
  });

  it("los enlaces de herramienta tienen cursor-pointer", () => {
    render(<BarraHerramientasDisenoAbierto />);

    const enlaces = screen.getAllByRole("link", { name: /Inkscape|Krita|Blender|HyperFrames|Kdenlive|Olive|Natron|OpenTimelineIO|FFmpeg|Audacity|Excalidraw|tldraw/i });
    for (const enlace of enlaces) {
      expect(enlace).toHaveClass("cursor-pointer");
    }
  });
});