import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

describe("ritmo-liquid-gradient", () => {
  it("contiene crearRitmoCuadros, ritmo.pedir y ritmo.cancelar y no usa requestAnimationFrame directo en el bucle", () => {
    const filePath = path.resolve(process.cwd(), "src/components/features/backgrounds/liquid-gradient/LiquidGradient.tsx");
    const content = fs.readFileSync(filePath, "utf8");

    expect(content).toContain("crearRitmoCuadros");
    expect(content).toContain("ritmo.pedir(");
    expect(content).toContain("ritmo.cancelar()");
    
    // Check that requestAnimationFrame is not called directly in animate or main loop
    // It should not contain reqId = requestAnimationFrame(...)
    expect(content).not.toMatch(/requestAnimationFrame\s*\(/);
  });
});
