/** PERF1214C · el grafo holográfico usa el ritmo de cuadros y respeta el modo de rendimiento. */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const archivo = resolve("src/components/network/holographic-graph.tsx");
const contenido = readFileSync(archivo, "utf8");

describe("PERF1214C · HolographicGraph respeta el modo de rendimiento", () => {
  it("importa crearRitmoCuadros desde '@/lib/perf/ritmo-cuadros'", () => {
    expect(contenido).toMatch(/from\s+["']@\/lib\/perf\/ritmo-cuadros["']/);
    expect(contenido).toMatch(/crearRitmoCuadros/);
  });

  it("crea una instancia de ritmo con crearRitmoCuadros()", () => {
    expect(contenido).toMatch(/const\s+ritmo\s*=\s*crearRitmoCuadros\(\)/);
  });

  it("usa ritmo.pedir() en el bucle principal en lugar de requestAnimationFrame", () => {
    expect(contenido).toMatch(/ritmo\.pedir\(/);
    // El bucle principal no debe usar requestAnimationFrame directo
    const lineasBucle = contenido.split("\n");
    let enBucle = false;
    for (const linea of lineasBucle) {
      if (linea.includes("const update = () =>")) enBucle = true;
      if (enBucle && linea.includes("ritmo.pedir(update)")) {
        enBucle = false;
        break;
      }
      if (enBucle && linea.includes("requestAnimationFrame(") && !linea.includes("//")) {
        throw new Error("Se encontró requestAnimationFrame directo en el bucle principal");
      }
    }
  });

  it("usa ritmo.cancelar() en la limpieza del efecto", () => {
    expect(contenido).toMatch(/ritmo\.cancelar\(\)/);
    // No debe quedar cancelAnimationFrame en la limpieza
    const lineasLimpieza = contenido.split("\n");
    let enLimpieza = false;
    for (const linea of lineasLimpieza) {
      if (linea.includes("return () =>")) enLimpieza = true;
      if (enLimpieza && linea.includes("cancelAnimationFrame(") && !linea.includes("//")) {
        throw new Error("Se encontró cancelAnimationFrame en la limpieza");
      }
      if (enLimpieza && linea.includes("};")) break;
    }
  });

  it("multiplica las actualizaciones de física por ritmo.pasos()", () => {
    expect(contenido).toMatch(/ritmo\.pasos\(\)/);
    expect(contenido).toMatch(/\.vx\s*\*\s*pasos/);
    expect(contenido).toMatch(/\.vy\s*\*\s*pasos/);
    expect(contenido).toMatch(/\.vz\s*\*\s*pasos/);
    expect(contenido).toMatch(/pulsePhase\s*\+\=\s*0\.05\s*\*\s*pasos/);
    expect(contenido).toMatch(/speed\s*\*\s*pasos/);
  });
});
