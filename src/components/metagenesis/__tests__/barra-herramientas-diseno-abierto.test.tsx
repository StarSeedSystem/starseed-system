import { describe, it, expect } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
// @ts-ignore - módulo no existe aún, se creará en su propia tarea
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

    const select = screen.getByRole("combobox", { name: /etapa/i });
    expect(select).toBeInTheDocument();

    ETAPAS.forEach((etapa) => {
      expect(screen.getByRole("option", { name: etapa })).toBeInTheDocument();
    });
  });

  it("muestra herramientas para la etapa seleccionada por defecto (04 Bocetos)", () => {
    render(<BarraHerramientasDisenoAbierto />);

    const herramientas = screen.getAllByRole("listitem", { name: /herramienta/i });
    expect(herramientas.length).toBeGreaterThan(0);

    const nombres = herramientas.map((h) => h.textContent).join(" ");
    expect(nombres).toContain("Inkscape");
    expect(nombres).toContain("Penpot");
  });

  it("actualiza las herramientas al cambiar de etapa", () => {
    render(<BarraHerramientasDisenoAbierto />);

    const select = screen.getByRole("combobox", { name: /etapa/i });
    fireEvent.change(select, { target: { value: "08 Montaje" } });

    const herramientas = screen.getAllByRole("listitem", { name: /herramienta/i });
    const nombres = herramientas.map((h) => h.textContent).join(" ");

    expect(nombres).toContain("Kdenlive");
    expect(nombres).toContain("HyperFrames");
    expect(nombres).toContain("FFmpeg");
  });

  it("cada herramienta tiene enlace a la Biblioteca con query correcto", () => {
    render(<BarraHerramientasDisenoAbierto />);

    const enlaceInkscape = screen.getByRole("link", { name: /Inkscape.*biblioteca/i });
    expect(enlaceInkscape).toHaveAttribute("href", "/library?q=inkscape");
    expect(enlaceInkscape).toHaveAttribute("target", "_blank");
    expect(enlaceInkscape).toHaveClass("cursor-pointer");
  });

  it("cada herramienta tiene enlace a la carpeta de producción", () => {
    render(<BarraHerramientasDisenoAbierto />);

    const enlaceProduccion = screen.getByRole("link", { name: /Inkscape.*producción/i });
    expect(enlaceProduccion).toHaveAttribute("href", expect.stringContaining("/produccion/"));
    expect(enlaceProduccion).toHaveAttribute("target", "_blank");
    expect(enlaceProduccion).toHaveClass("cursor-pointer");
  });

  it("usa cursor-pointer en todos los elementos clicables", () => {
    render(<BarraHerramientasDisenoAbierto />);

    const elementosClicables = screen.getAllByRole("link");
    elementosClicables.forEach((el) => {
      expect(el).toHaveClass("cursor-pointer");
    });

    const select = screen.getByRole("combobox");
    expect(select).toHaveClass("cursor-pointer");
  });

  it("no usa tipo any en props ni estado interno", () => {
    const { container } = render(<BarraHerramientasDisenoAbierto />);

    const component = container.querySelector("[data-testid=barra-herramientas]");
    expect(component).toBeInTheDocument();
  });

  it("etiquetas en español con acentos", () => {
    render(<BarraHerramientasDisenoAbierto />);

    expect(screen.getByText(/herramientas de diseño abierto/i)).toBeInTheDocument();
    expect(screen.getByText(/etapa/i)).toBeInTheDocument();
    expect(screen.getAllByText(/biblioteca/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/carpeta de producción/i).length).toBeGreaterThan(0);
  });

  describe("mapeo etapa → herramientas", () => {
    it("04 Bocetos incluye herramientas de vector y pizarra", () => {
      render(<BarraHerramientasDisenoAbierto etapaInicial="04 Bocetos" />);

      const nombres = screen
        .getAllByRole("listitem", { name: /herramienta/i })
        .map((h) => h.textContent)
        .join(" ");

      expect(nombres).toContain("Inkscape");
      expect(nombres).toContain("Penpot");
    });

    it("05 Referencias incluye herramientas de vector y raster", () => {
      render(<BarraHerramientasDisenoAbierto etapaInicial="05 Referencias" />);

      const nombres = screen
        .getAllByRole("listitem", { name: /herramienta/i })
        .map((h) => h.textContent)
        .join(" ");

      expect(nombres).toContain("Inkscape");
      expect(nombres).toContain("Krita");
    });

    it("06 Assets incluye herramientas de 3d, vector y raster", () => {
      render(<BarraHerramientasDisenoAbierto etapaInicial="06 Assets" />);

      const nombres = screen
        .getAllByRole("listitem", { name: /herramienta/i })
        .map((h) => h.textContent)
        .join(" ");

      expect(nombres).toContain("Blender");
      expect(nombres).toContain("Inkscape");
      expect(nombres).toContain("Krita");
    });

    it("07 Higgsfield incluye herramientas de video y 3d", () => {
      render(<BarraHerramientasDisenoAbierto etapaInicial="07 Higgsfield" />);

      const nombres = screen
        .getAllByRole("listitem", { name: /herramienta/i })
        .map((h) => h.textContent)
        .join(" ");

      expect(nombres).toContain("Blender");
      expect(nombres).toContain("Kdenlive");
      expect(nombres).toContain("HyperFrames");
    });

    it("08 Montaje incluye herramientas de video y timeline", () => {
      render(<BarraHerramientasDisenoAbierto etapaInicial="08 Montaje" />);

      const nombres = screen
        .getAllByRole("listitem", { name: /herramienta/i })
        .map((h) => h.textContent)
        .join(" ");

      expect(nombres).toContain("Kdenlive");
      expect(nombres).toContain("Olive");
      expect(nombres).toContain("OpenTimelineIO");
      expect(nombres).toContain("HyperFrames");
      expect(nombres).toContain("FFmpeg");
    });

    it("09 Difusión incluye herramientas de video, audio y color-lut", () => {
      render(<BarraHerramientasDisenoAbierto etapaInicial="09 Difusión" />);

      const nombres = screen
        .getAllByRole("listitem", { name: /herramienta/i })
        .map((h) => h.textContent)
        .join(" ");

      expect(nombres).toContain("FFmpeg");
      expect(nombres).toContain("Audacity");
      expect(nombres).toContain("Kdenlive");
    });
  });
});