/** DIR1125E · el harmonic-graph-3d respeta el modo de rendimiento. */
import { describe, expect, it } from "vitest";
import * as fs from "fs";
import * as path from "path";

const archivo = fs.readFileSync(
  path.join("src", "components", "network", "harmonic-graph-3d.tsx"),
  "utf-8",
);

describe("DIR1125E · harmonic-graph-3d usa ritmo de cuadros", () => {
  it("importa crearRitmoCuadros", () => {
    expect(archivo).toContain("crearRitmoCuadros");
  });

  it("usa ritmo.pedir( en el bucle principal", () => {
    expect(archivo).toContain("ritmo.pedir(");
  });

  it("usa ritmo.cancelar() en la limpieza", () => {
    expect(archivo).toContain("ritmo.cancelar()");
  });

  it("no usa requestAnimationFrame directo en el bucle principal", () => {
    const regex = /requestAnimationFrame\(/;
    const matches = archivo.match(regex);
    // El único requestAnimationFrame está en un archivo diferente (holographic-graph.tsx)
    // este archivo debe no tenerlo en el bucle principal
    const loopSection = archivo.slice(
      archivo.indexOf("function loop"),
      archivo.indexOf("return () => {",
        archivo.indexOf("function loop")),
    );
    expect(loopSection).not.toMatch(/requestAnimationFrame\(/);
  });
});
