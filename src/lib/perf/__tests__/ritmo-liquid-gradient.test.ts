/** BKL1214 · LiquidGradient usa crearRitmoCuadros y no requestAnimationFrame directo. */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const archivo = resolve(__dirname, "../../../components/features/backgrounds/liquid-gradient/LiquidGradient.tsx");
const codigo = readFileSync(archivo, "utf8");

describe("BKL1214 · LiquidGradient respeta el modo de rendimiento", () => {
  it("importa crearRitmoCuadros desde @/lib/perf/ritmo-cuadros", () => {
    expect(codigo).toMatch(/import\s+\{\s*crearRitmoCuadros\s*\}\s+from\s+["']@\/lib\/perf\/ritmo-cuadros["']/);
  });

  it("crea una instancia de ritmo con crearRitmoCuadros()", () => {
    expect(codigo).toMatch(/const\s+ritmo\s*=\s*crearRitmoCuadros\(\)/);
  });

  it("usa ritmo.pedir() para el bucle de animación", () => {
    expect(codigo).toMatch(/ritmo\.pedir\(/);
  });

  it("usa ritmo.cancelar() en la limpieza del efecto", () => {
    expect(codigo).toMatch(/ritmo\.cancelar\(\)/);
  });

  it("usa ritmo.pasos() para escalar el delta de tiempo", () => {
    expect(codigo).toMatch(/ritmo\.pasos\(\)/);
  });

  it("no usa requestAnimationFrame directo en el bucle principal", () => {
    // El bucle principal no debe llamar a requestAnimationFrame directamente
    // Permitimos que aparezca en comentarios o strings, pero no como llamada activa en animate
    const lineas = codigo.split("\n");
    let enBucleAnimate = false;
    for (const linea of lineas) {
      const limpia = linea.trim();
      if (limpia.includes("const animate") || limpia.includes("const animate =")) {
        enBucleAnimate = true;
      }
      if (enBucleAnimate && limpia.includes("requestAnimationFrame(") && !limpia.startsWith("//")) {
        expect.fail("Se encontró requestAnimationFrame directo dentro del bucle animate");
      }
      if (enBucleAnimate && limpia === "}") {
        enBucleAnimate = false;
      }
    }
  });

  it("no usa cancelAnimationFrame directo en la limpieza", () => {
    expect(codigo).not.toMatch(/cancelAnimationFrame\(reqId\)/);
  });
});
