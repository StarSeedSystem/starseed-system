import { describe, it, expect } from "vitest";
import { migasDeRuta, rutaDeArchivo } from "@/lib/library/breadcrumbs";

describe("migasDeRuta", () => {
  it("devuelve solo la raíz cuando la ruta está vacía", () => {
    expect(migasDeRuta("")).toEqual([{ id: null, name: "Producción StarSeed" }]);
  });

  it("devuelve raíz y un tramo", () => {
    expect(migasDeRuta("A")).toEqual([
      { id: null, name: "Producción StarSeed" },
      { id: "A", name: "A" },
    ]);
  });

  it("devuelve raíz y tres tramos con nombres especiales", () => {
    expect(migasDeRuta("A·B/C#D/(E)")).toEqual([
      { id: null, name: "Producción StarSeed" },
      { id: "A·B", name: "A·B" },
      { id: "A·B/C#D", name: "C#D" },
      { id: "A·B/C#D/(E)", name: "(E)" },
    ]);
  });
});

describe("rutaDeArchivo", () => {
  it("devuelve el archivo tal cual si ya contiene '/'", () => {
    expect(rutaDeArchivo("carpeta", "sub/archivo.txt")).toBe("sub/archivo.txt");
  });

  it("une carpeta y archivo cuando el archivo no contiene '/'", () => {
    expect(rutaDeArchivo("A/B/C", "archivo.txt")).toBe("A/B/C/archivo.txt");
  });

  it("devuelve solo el archivo si la carpeta está vacía", () => {
    expect(rutaDeArchivo("", "archivo.txt")).toBe("archivo.txt");
  });
});
