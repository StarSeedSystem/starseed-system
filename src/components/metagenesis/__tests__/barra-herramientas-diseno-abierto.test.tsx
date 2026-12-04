// @vitest-environment-options {"url": "https://starseed-os.vercel.app/metagenesis"}
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { herramientasParaSuperficie, type HerramientaCreativa } from "@/lib/library/puente-herramientas-creativas";

vi.mock("@/lib/library/puente-herramientas-creativas", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/library/puente-herramientas-creativas")>();
  return {
    ...actual,
    herramientasParaSuperficie: vi.fn((superficie: string) =>
      actual.herramientasParaSuperficie(superficie as "metagenesis")
    ),
  };
});

import { AppearanceProvider } from "@/context/appearance-context";
import { BarraHerramientasDisenoAbierto } from "../barra-herramientas-diseno-abierto";

function pintar() {
  return render(
    <AppearanceProvider>
      <BarraHerramientasDisenoAbierto />
    </AppearanceProvider>
  );
}

function obtenerTarjetas() {
  const container = screen.getByTestId("barra-herramientas-diseno-abierto");
  return container.querySelectorAll('[role="listitem"]');
}

describe("BarraHerramientasDisenoAbierto", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });
  afterEach(() => cleanup());

  it("renderiza el selector de etapas con las 6 opciones", () => {
    pintar();
    const select = screen.getByRole("combobox");
    expect(select).toBeInTheDocument();
    const opciones = select.querySelectorAll("option");
    expect(opciones).toHaveLength(6);
    expect(opciones[0]).toHaveTextContent("04 Bocetos");
    expect(opciones[1]).toHaveTextContent("05 Referencias");
    expect(opciones[2]).toHaveTextContent("06 Assets");
    expect(opciones[3]).toHaveTextContent("07 Higgsfield");
    expect(opciones[4]).toHaveTextContent("08 Montaje");
    expect(opciones[5]).toHaveTextContent("09 Difusión");
  });

  it("muestra herramientas relevantes para la etapa seleccionada por defecto (04 Bocetos)", () => {
    pintar();
    // 04 Bocetos → 3d, vector, raster → blender, inkscape, krita
    expect(screen.getByText("Blender")).toBeInTheDocument();
    expect(screen.getByText("Inkscape")).toBeInTheDocument();
    expect(screen.getByText("Krita")).toBeInTheDocument();
  });

  it("actualiza las herramientas al cambiar de etapa", () => {
    pintar();
    const select = screen.getByRole("combobox");
    fireEvent.change(select, { target: { value: "08 Montaje" } });
    // 08 Montaje → video, timeline → kdenlive, olive, natron, hyperframes, opentimelineio, ffmpeg, blender (tiene video)
    expect(screen.getByText("Kdenlive")).toBeInTheDocument();
    expect(screen.getByText("Olive")).toBeInTheDocument();
    expect(screen.getByText("Natron")).toBeInTheDocument();
    expect(screen.getByText("HyperFrames")).toBeInTheDocument();
    expect(screen.getByText("OpenTimelineIO")).toBeInTheDocument();
    expect(screen.getByText("FFmpeg")).toBeInTheDocument();
    expect(screen.getByText("Blender")).toBeInTheDocument();
    // Inkscape no tiene video ni timeline
    expect(screen.queryByText("Inkscape")).not.toBeInTheDocument();
    expect(screen.queryByText("Krita")).not.toBeInTheDocument();
  });

  it("cada herramienta tiene enlace a la Biblioteca con query correcto", () => {
    pintar();
    const tarjetas = obtenerTarjetas();
    const blenderCard = within(tarjetas[2] as HTMLElement);
    // El primer enlace de la tarjeta es el del nombre de la herramienta
    const enlaces = blenderCard.getAllByRole("link");
    const enlaceNombre = enlaces[0];
    expect(enlaceNombre).toHaveTextContent("Blender");
    expect(enlaceNombre).toHaveAttribute("href", "/library?q=blender");
    expect(enlaceNombre).toHaveAttribute("target", "_blank");
    expect(enlaceNombre).toHaveAttribute("rel", "noopener noreferrer");
  });

  it("cada herramienta muestra su carpeta de producción", () => {
    pintar();
    const tarjetas = obtenerTarjetas();
    // Verificamos que al menos una tarjeta muestra la carpeta
    const primeraTarjeta = within(tarjetas[0] as HTMLElement);
    expect(primeraTarjeta.getByText("04 Bocetos Blender")).toBeInTheDocument();
  });

  it("cambia la carpeta de producción al cambiar de etapa", () => {
    pintar();
    const select = screen.getByRole("combobox");
    fireEvent.change(select, { target: { value: "06 Assets" } });
    const tarjetas = obtenerTarjetas();
    const primeraTarjeta = within(tarjetas[0] as HTMLElement);
    expect(primeraTarjeta.getByText("06 Assets")).toBeInTheDocument();
    // La carpeta anterior no debe estar en la primera tarjeta
    expect(primeraTarjeta.queryByText("04 Bocetos Blender")).not.toBeInTheDocument();
  });

  it("los botones y enlaces tienen cursor-pointer", () => {
    pintar();
    const select = screen.getByRole("combobox");
    expect(select).toHaveClass("cursor-pointer");
    const tarjetas = obtenerTarjetas();
    const blenderCard = within(tarjetas[2] as HTMLElement);
    const enlaces = blenderCard.getAllByRole("link");
    // Ambos enlaces (nombre y carpeta) deben tener cursor-pointer
    expect(enlaces[0]).toHaveClass("cursor-pointer");
    expect(enlaces[1]).toHaveClass("cursor-pointer");
  });

  it("llama a herramientasParaSuperficie con 'metagenesis'", () => {
    pintar();
    expect(herramientasParaSuperficie).toHaveBeenCalledWith("metagenesis");
  });

  it("muestra el nombre de la herramienta y sus formatos", () => {
    pintar();
    expect(screen.getByText("Blender")).toBeInTheDocument();
    expect(screen.getByText("3d, video")).toBeInTheDocument();
  });

  it("etapa 09 Difusión muestra herramientas de video, audio y color-lut", () => {
    pintar();
    const select = screen.getByRole("combobox");
    fireEvent.change(select, { target: { value: "09 Difusión" } });
    expect(screen.getByText("FFmpeg")).toBeInTheDocument();
    expect(screen.getByText("Audacity")).toBeInTheDocument();
    expect(screen.getByText("Kdenlive")).toBeInTheDocument();
  });
});
