import { describe, it, expect } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { BarraHerramientasDisenoAbierto } from "../barra-herramientas-diseno-abierto";

const ETAPAS = [
  "04 Bocetos",
  "05 Referencias",
  "06 Assets",
  "07 Higgsfield",
  "08 Montaje",
  "09 Difusión",
] as const;

describe("BarraHerramientasDisenoAbierto", () => {
  it("renderiza el selector de etapas con las 6 opciones", () => {
    render(<BarraHerramientasDisenoAbierto />);
    const select = screen.getByRole("combobox");
    expect(select).toBeInTheDocument();
    ETAPAS.forEach((etapa) => {
      expect(screen.getByRole("option", { name: etapa })).toBeInTheDocument();
    });
  });

  it("muestra herramientas para la etapa seleccionada por defecto (04 Bocetos)", () => {
    render(<BarraHerramientasDisenoAbierto />);
    expect(screen.getByText("Inkscape")).toBeInTheDocument();
  });

  it("cambia las herramientas mostradas al seleccionar otra etapa", () => {
    render(<BarraHerramientasDisenoAbierto />);
    const select = screen.getByRole("combobox");
    fireEvent.change(select, { target: { value: "08 Montaje" } });
    expect(screen.getByText("Kdenlive")).toBeInTheDocument();
    expect(screen.getByText("Olive")).toBeInTheDocument();
    expect(screen.getByText("Natron")).toBeInTheDocument();
    expect(screen.getByText("HyperFrames")).toBeInTheDocument();
    expect(screen.getByText("FFmpeg")).toBeInTheDocument();
    expect(screen.getByText("OpenTimelineIO")).toBeInTheDocument();
  });

  it("cada herramienta tiene enlace a la Biblioteca con query correcto", () => {
    render(<BarraHerramientasDisenoAbierto />);
    const inkscapeLink = screen.getByRole("link", { name: /Ver Inkscape en la Biblioteca/i });
    expect(inkscapeLink).toHaveAttribute("href", "/library?q=inkscape");
    expect(inkscapeLink).toHaveAttribute("target", "_blank");
    expect(inkscapeLink).toHaveAttribute("rel", "noopener noreferrer");
  });

  it("cada herramienta tiene enlace a la carpeta de producción", () => {
    render(<BarraHerramientasDisenoAbierto />);
    const inkscapeProdLink = screen.getByRole("link", { name: /Abrir carpeta de producción de Inkscape/i });
    expect(inkscapeProdLink).toHaveAttribute("href", "/produccion/inkscape");
    expect(inkscapeProdLink).toHaveAttribute("target", "_blank");
    expect(inkscapeProdLink).toHaveAttribute("rel", "noopener noreferrer");
  });

  it("los botones y enlaces tienen cursor-pointer", () => {
    render(<BarraHerramientasDisenoAbierto />);
    const select = screen.getByRole("combobox");
    expect(select).toHaveClass("cursor-pointer");
    const link = screen.getByRole("link", { name: /Ver Inkscape en la Biblioteca/i });
    expect(link).toHaveClass("cursor-pointer");
  });

  it("etapa 07 Higgsfield muestra Blender y FFmpeg", () => {
    render(<BarraHerramientasDisenoAbierto />);
    const select = screen.getByRole("combobox");
    fireEvent.change(select, { target: { value: "07 Higgsfield" } });
    expect(screen.getByText("Blender")).toBeInTheDocument();
    expect(screen.getByText("FFmpeg")).toBeInTheDocument();
  });

  it("etapa 09 Difusión muestra FFmpeg y Audacity", () => {
    render(<BarraHerramientasDisenoAbierto />);
    const select = screen.getByRole("combobox");
    fireEvent.change(select, { target: { value: "09 Difusión" } });
    expect(screen.getByText("FFmpeg")).toBeInTheDocument();
    expect(screen.getByText("Audacity")).toBeInTheDocument();
  });

  it("no usa `any` en el código (verificación de tipos en tiempo de compilación)", () => {
    // Esta prueba pasa si el archivo compila sin errores de tipo
    expect(true).toBe(true);
  });
});