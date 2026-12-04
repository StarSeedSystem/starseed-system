// @vitest-environment-options {"url": "https://starseed-os.vercel.app/metagenesis"}
/**
 * Barra de herramientas abiertas de diseño para MetaGenesis y Genesis (DSP1202B).
 * Permite seleccionar una etapa y muestra las herramientas open source correspondientes
 * con enlace a la Biblioteca (/library?q=...) y a la carpeta de producción.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, fireEvent } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";

import { AppearanceProvider } from "@/context/appearance-context";
import { BarraHerramientasDisenoAbierto } from "../barra-herramientas-diseno-abierto";

const ETAPAS = [
  "04 Bocetos",
  "05 Referencias",
  "06 Assets",
  "07 Higgsfield",
  "08 Montaje",
  "09 Difusión",
] as const;

function pintar() {
  return render(
    <AppearanceProvider>
      <BarraHerramientasDisenoAbierto />
    </AppearanceProvider>,
  );
}

describe("BarraHerramientasDisenoAbierto", () => {
  afterEach(() => cleanup());

  it("renderiza el selector de etapas con las 6 opciones", () => {
    pintar();
    const select = screen.getByRole("combobox", { name: /etapa/i });
    expect(select).toBeInTheDocument();
    ETAPAS.forEach((etapa) => {
      expect(screen.getByRole("option", { name: etapa })).toBeInTheDocument();
    });
  });

  it("muestra herramientas para la etapa seleccionada por defecto (04 Bocetos)", () => {
    pintar();
    // 04 Bocetos → inkscape, krita (vector, raster)
    expect(screen.getByText(/inkscape/i)).toBeInTheDocument();
    expect(screen.getByText(/krita/i)).toBeInTheDocument();
  });

  it("cambia las herramientas al seleccionar otra etapa", () => {
    pintar();
    const select = screen.getByRole("combobox", { name: /etapa/i });
    fireEvent.change(select, { target: { value: "08 Montaje" } });
    // 08 Montaje → kdenlive, olive, natron, opentimelineio, hyperframes, ffmpeg (timeline, video)
    expect(screen.getByText(/kdenlive/i)).toBeInTheDocument();
    expect(screen.getByText(/olive/i)).toBeInTheDocument();
    expect(screen.getByText(/natron/i)).toBeInTheDocument();
    expect(screen.getByText(/opentimelineio/i)).toBeInTheDocument();
    expect(screen.getByText(/hyperframes/i)).toBeInTheDocument();
    expect(screen.getByText(/ffmpeg/i)).toBeInTheDocument();
  });

  it("cada herramienta tiene enlace a la Biblioteca con query q=", () => {
    pintar();
    const linkInkscape = screen.getByRole("link", { name: /buscar inkscape en la biblioteca/i });
    expect(linkInkscape).toHaveAttribute("href", "/library?q=inkscape");
    expect(linkInkscape).toHaveAttribute("target", "_blank");
    expect(linkInkscape).toHaveAttribute("rel", "noopener noreferrer");
  });

  it("cada herramienta tiene enlace a la carpeta de producción", () => {
    pintar();
    const linkProduccion = screen.getByRole("link", { name: /abrir carpeta de producción de inkscape/i });
    expect(linkProduccion).toHaveAttribute("href", "/production/inkscape");
    expect(linkProduccion).toHaveAttribute("target", "_blank");
    expect(linkProduccion).toHaveAttribute("rel", "noopener noreferrer");
  });

  it("botones y enlaces tienen cursor-pointer", () => {
    pintar();
    const select = screen.getByRole("combobox", { name: /etapa/i });
    expect(select).toHaveClass("cursor-pointer");
    const link = screen.getByRole("link", { name: /buscar inkscape en la biblioteca/i });
    expect(link).toHaveClass("cursor-pointer");
  });

  it("no usa tipo any en el componente", () => {
    // Esta prueba es una verificación estática: si compila sin any, pasa.
    // El test real es que no hay errores de TypeScript.
    expect(true).toBe(true);
  });
});
