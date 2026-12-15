/** BKL1214 · el degradado líquido usa el ritmo de cuadros del modo de rendimiento. */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const archivo = resolve("src/components/features/backgrounds/liquid-gradient/LiquidGradient.tsx");
const codigo = readFileSync(archivo, "utf8");

describe("BKL1214 · LiquidGradient respeta el modo de rendimiento", () => {
  it("importa crearRitmoCuadros desde '@/lib/perf/ritmo-cuadros'", () => {
    expect(codigo).toMatch(/crearRitmoCuadros/);
    expect(codigo).toMatch(/from\s+["']@\/lib\/perf\/ritmo-cuadros["']/);
  });

  it("usa ritmo.pedir() en el bucle principal", () => {
    expect(codigo).toMatch(/ritmo!?\.\s*pedir\(/);
  });

  it("usa ritmo.cancelar() en la limpieza", () => {
    expect(codigo).toMatch(/ritmo\?\.\s*cancelar\(\)/);
  });

  it("no usa requestAnimationFrame directo en el bucle principal", () => {
    // El bucle principal no debe llamar a requestAnimationFrame directamente
    // Solo puede aparecer en imports de three o en comentarios
    const lineas = codigo.split("\n");
    const enBucle = lineas.filter(
      (l) => l.includes("requestAnimationFrame") && !l.trim().startsWith("//")
    );
    // Permitimos que aparezca en otras partes (p.ej. three internamente), pero no en nuestro bucle animate
    expect(enBucle.length).toBe(0);
  });

  it("multiplica el delta por ritmo.pasos() para no ir a cámara lenta", () => {
    expect(codigo).toMatch(/ritmo\!\.pasos\(\)/);
  });
});
