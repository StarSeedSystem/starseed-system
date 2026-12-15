/** PERF1214B · el liquid-gradient respeta el modo de rendimiento. */
import { describe, expect, it } from "vitest";
import * as fs from "fs";
import * as path from "path";

const archivo = fs.readFileSync(
  path.join("src", "components", "features", "backgrounds", "liquid-gradient", "LiquidGradient.tsx"),
  "utf-8",
);

describe("PERF1214B · LiquidGradient usa ritmo de cuadros", () => {
  it("importa crearRitmoCuadros", () => {
    expect(archivo).toContain("crearRitmoCuadros");
  });

  it("usa ritmo.pedir( en el bucle principal", () => {
    expect(archivo).toMatch(/ritmo!.pedir\(/);
  });

  it("usa ritmo.cancelar() en la limpieza", () => {
    expect(archivo).toMatch(/ritmo\?\.cancelar\(\)/);
  });

  it("no usa requestAnimationFrame directo en el bucle principal", () => {
    const loopSection = archivo.slice(
      archivo.indexOf("const animate"),
      archivo.indexOf("return () => {",
        archivo.indexOf("const animate")),
    );
    expect(loopSection).not.toMatch(/requestAnimationFrame\(/);
  });
});
