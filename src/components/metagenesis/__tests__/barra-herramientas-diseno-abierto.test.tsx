import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { AppearanceProvider } from "@/context/appearance-context";
import { BarraHerramientasDisenoAbierto } from "../barra-herramientas-diseno-abierto";

function pintar() {
  return render(
    <AppearanceProvider>
      <BarraHerramientasDisenoAbierto />
    </AppearanceProvider>,
  );
}

describe("BarraHerramientasDisenoAbierto", () => {
  it("renderiza las seis etapas del pipeline", () => {
    pintar();
    const etapas = [
      "04 Bocetos",
      "05 Referencias",
      "06 Assets",
      "07 Higgsfield",
      "08 Montaje",
      "09 Difusión",
    ];
    for (const etapa of etapas) {
      expect(screen.getByText(etapa)).toBeInTheDocument();
    }
  });

  it("muestra herramientas para la etapa seleccionada con enlaces a Library y carpeta de producción", () => {
    pintar();
    // Seleccionar etapa "06 Assets" (Blender)
    const botonAssets = screen.getByRole("button", { name: /06 Assets/i });
    botonAssets.click();
    // Debe mostrar Blender con enlaces
    expect(screen.getByText("Blender")).toBeInTheDocument();
    const enlaceLibrary = screen.getByRole("link", { name: /Blender en Library/i });
    expect(enlaceLibrary).toHaveAttribute("href", "/library?q=blender");
    const enlaceProduccion = screen.getByRole("link", { name: /carpeta de producción/i });
    expect(enlaceProduccion).toHaveAttribute("href", expect.stringContaining("/produccion"));
  });

  it("los botones de etapa y enlaces tienen cursor-pointer", () => {
    pintar();
    const botonBocetos = screen.getByRole("button", { name: /04 Bocetos/i });
    expect(botonBocetos).toHaveClass("cursor-pointer");
    const enlaceLibrary = screen.getByRole("link", { name: /en Library/i });
    expect(enlaceLibrary).toHaveClass("cursor-pointer");
  });
});
