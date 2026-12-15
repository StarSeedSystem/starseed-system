import { describe, it, expect } from "vitest";
import { migasDeRuta, rutaDeArchivo } from "../capa-produccion-utils";

describe("migasDeRuta", () => {
  it("debe retornar la raíz para una ruta vacía", () => {
    expect(migasDeRuta("")).toEqual([{ id: null, name: "Producción StarSeed" }]);
  });

  it("debe retornar la raíz y un tramo", () => {
    expect(migasDeRuta("A")).toEqual([
      { id: null, name: "Producción StarSeed" },
      { id: "A", name: "A" },
    ]);
  });

  it("debe manejar tres niveles A/B/C", () => {
    expect(migasDeRuta("A/B/C")).toEqual([
      { id: null, name: "Producción StarSeed" },
      { id: "A", name: "A" },
      { id: "A/B", name: "B" },
      { id: "A/B/C", name: "C" },
    ]);
  });

  it("debe manejar ruta con caracteres especiales (varios tramos)", () => {
    expect(migasDeRuta("A·B/#C(D)")).toEqual([
      { id: null, name: "Producción StarSeed" },
      { id: "A·B", name: "A·B" },
      { id: "A·B/#C(D)", name: "#C(D)" },
    ]);
  });
});

describe("rutaDeArchivo", () => {
  it("debe retornar el archivo tal cual si ya tiene ruta", () => {
    expect(rutaDeArchivo("A/B", "C/D/archivo.txt")).toBe("C/D/archivo.txt");
  });

  it("debe unir carpeta y archivo si el archivo no tiene ruta", () => {
    expect(rutaDeArchivo("A/B", "archivo.txt")).toBe("A/B/archivo.txt");
  });

  it("debe retornar solo el nombre si no hay carpeta", () => {
    expect(rutaDeArchivo("", "archivo.txt")).toBe("archivo.txt");
  });
});
