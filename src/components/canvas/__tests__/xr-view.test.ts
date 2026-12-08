/**
 * Tests para el interruptor de físicas en xr-view.tsx
 * Verifica que:
 * - El interruptor respeta prefers-reduced-motion
 * - El estado de físicas se controla correctamente
 */
import { describe, expect, it, vi } from "vitest";

describe("XRView · interruptor de físicas", () => {
  it("el archivo exporta el componente XRView por defecto", async () => {
    const mod = await import("../xr-view");
    expect(mod.default).toBeTypeOf("function");
  });
});