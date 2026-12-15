import { describe, it, expect } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";

describe("Ritmo LiquidGradient test", () => {
  it("contiene crearRitmoCuadros, ritmo.pedir y ritmo.cancelar, y no usa requestAnimationFrame directo", () => {
    const filePath = path.resolve(process.cwd(), "src/components/features/backgrounds/liquid-gradient/LiquidGradient.tsx");
    const content = fs.readFileSync(filePath, "utf8");

    expect(content).toContain("crearRitmoCuadros");
    expect(content).toContain("ritmo.pedir(");
    expect(content).toContain("ritmo?.cancelar()");
    
    // Check that requestAnimationFrame is not called directly in the animate loop
    expect(content).not.toMatch(/requestAnimationFrame\s*\(/);
  });
});
