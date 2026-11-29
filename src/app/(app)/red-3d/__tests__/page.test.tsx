import { describe, expect, it } from "vitest";
import { textoDeVista, type VistaRed } from "../page";

const VISTAS: VistaRed[] = ["motor", "clasica"];

describe("red 3D · motor Ramas 4D como vista principal", () => {
  it("la vista principal se explica como el motor Ramas 4D y guarda referencias", () => {
    const texto = textoDeVista("motor");
    expect(texto.titulo).toMatch(/Red 3D/i);
    expect(texto.descripcion).toMatch(/Ramas 4D/i);
    expect(texto.descripcion).toMatch(/referencias/i);
  });

  it("la vista clásica conserva el grafo 3D de siempre", () => {
    const texto = textoDeVista("clasica");
    expect(texto.descripcion).toMatch(/clásica/i);
    expect(texto.descripcion).toMatch(/3D/i);
  });

  it("las dos vistas comparten título y cambian la descripción", () => {
    expect(new Set(VISTAS.map((vista) => textoDeVista(vista).titulo)).size).toBe(1);
    expect(new Set(VISTAS.map((vista) => textoDeVista(vista).descripcion)).size).toBe(2);
  });
});
