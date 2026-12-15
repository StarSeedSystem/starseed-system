/** PERF1214E · el fondo vivo respeta el modo de rendimiento usando crearRitmoCuadros. */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const archivo = resolve("src/components/ui/backgrounds/living-background.tsx");
const contenido = readFileSync(archivo, "utf8");

describe("PERF1214E · living-background usa el ritmo de cuadros del modo de rendimiento", () => {
  it("importa crearRitmoCuadros desde '@/lib/perf/ritmo-cuadros'", () => {
    expect(contenido).toMatch(/from\s+["']@\/lib\/perf\/ritmo-cuadros["']/);
    expect(contenido).toMatch(/crearRitmoCuadros/);
  });

  it("crea el ritmo con crearRitmoCuadros()", () => {
    expect(contenido).toMatch(/const\s+ritmo\s*=\s*crearRitmoCuadros\(\)/);
  });

  it("pide cuadros con ritmo.pedir()", () => {
    expect(contenido).toMatch(/ritmo\.pedir\(/);
  });

  it("cancela el ritmo con ritmo.cancelar() en la limpieza", () => {
    expect(contenido).toMatch(/ritmo\.cancelar\(\)/);
  });

  it("no usa requestAnimationFrame directo en el bucle principal", () => {
    const buclePrincipal = contenido.slice(contenido.indexOf("const ritmo"), contenido.indexOf("return () =>"));
    expect(buclePrincipal).not.toMatch(/requestAnimationFrame\(/);
  });
});
