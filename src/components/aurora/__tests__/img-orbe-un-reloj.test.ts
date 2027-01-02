// @vitest-environment node
/**
 * Un solo reloj de fase para el orbe Aurora: respiración, ping y anillo salen del mismo ciclo
 * (armónicos enteros), nadie arranca en una fase al azar y en los modos calmados no hay reloj.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const leer = (archivo: string) => readFileSync(join(process.cwd(), "src/components/aurora", archivo), "utf8");

describe("el orbe de Aurora lleva un solo reloj", () => {
  const css = leer("aurora-orb.module.css");

  it("declara un único ciclo y deriva de él los tres movimientos", () => {
    expect(css).toMatch(/--aurora-ciclo:\s*5\.6s;/);
    expect(css).toContain("animation: aurora-breathe var(--aurora-ciclo) ease-in-out infinite;");
    expect(css).toContain("animation: aurora-ping calc(var(--aurora-ciclo) / 2) cubic-bezier(0.22, 0.61, 0.36, 1) infinite;");
    expect(css).toContain("animation: aurora-spin calc(var(--aurora-ciclo) * 4) linear infinite;");
  });

  it("no deja ninguna duración suelta en las animaciones", () => {
    expect(css).not.toMatch(/animation:\s*aurora-[a-z]+\s+\d/);
  });

  it("en modo eco apaga los relojes y deja el ping en opacidad fija", () => {
    for (const attr of ['data-perf="eco"', 'data-rendimiento="eco"', 'data-rendimiento-efectivo="eco"']) {
      for (const clase of [".root", ".sphere", ".ring", ".ping"]) {
        expect(css).toMatch(new RegExp(`:global\\(html\\[${attr}\\]\\) \\${clase}[,\\s][^{}]*\\{\\s*animation:\\s*none;`));
      }
      expect(css).toMatch(new RegExp(`:global\\(html\\[${attr}\\]\\) \\.ping[^{}]*\\{\\s*opacity:\\s*0\\.35;`));
    }
  });

  it("el lienzo no arranca en una fase al azar", () => {
    expect(leer("aurora-orb.tsx")).not.toMatch(/=\s*Math\.random\(/);
  });
});
