import { describe, expect, it } from "vitest";
import { textoDeVista, type VistaMemorias } from "../page";

const VISTAS: VistaMemorias[] = ["motor", "clasica"];

describe("mapa 3D de memorias · motor Ramas 4D como vista principal", () => {
  it("la vista principal presenta los recuerdos vivos del motor Ramas 4D", () => {
    const texto = textoDeVista("motor");
    expect(texto.titulo).toMatch(/memorias/i);
    expect(texto.descripcion).toMatch(/Ramas 4D/i);
    expect(texto.descripcion).toMatch(/recuerdos/i);
  });

  it("la vista clásica conserva el mapa 3D de siempre", () => {
    const texto = textoDeVista("clasica");
    expect(texto.descripcion).toMatch(/clásica/i);
    expect(texto.descripcion).toMatch(/3D/i);
  });

  it("las dos vistas comparten título y cambian la descripción", () => {
    expect(new Set(VISTAS.map((vista) => textoDeVista(vista).titulo)).size).toBe(1);
    expect(new Set(VISTAS.map((vista) => textoDeVista(vista).descripcion)).size).toBe(2);
  });
});
