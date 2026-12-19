import { describe, it, expect } from "vitest";
import { obtenerVersiones, filtrarVersiones } from "../ramas-version";

describe("ramas-version", () => {
  it("debería obtener una lista de versiones", () => {
    const versiones = obtenerVersiones();
    expect(versiones.length).toBeGreaterThan(0);
    expect(versiones[0]).toHaveProperty("id");
  });

  it("debería filtrar versiones por etiqueta", () => {
    const versiones = obtenerVersiones();
    const oficiales = filtrarVersiones(versiones, "Oficial · beta");
    expect(oficiales.every(v => v.etiqueta === "Oficial · beta")).toBe(true);
  });

  it("debería devolver todas las versiones cuando el filtro es 'Todas'", () => {
    const versiones = obtenerVersiones();
    const todas = filtrarVersiones(versiones, "Todas");
    expect(todas.length).toBe(versiones.length);
  });
});
