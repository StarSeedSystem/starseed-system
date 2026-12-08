/**
 * Tests para RapierWrapper y carga diferida de físicas.
 * Verifica el comportamiento del componente de bajo nivel.
 */
import { describe, expect, it } from "vitest";

describe("RapierWrapper · carga diferida", () => {
  it("exporta un componente funcional", async () => {
    const mod = await import("../rapier-wrapper");
    expect(mod.default).toBeTypeOf("function");
    expect(mod.RapierWrapper).toBeTypeOf("function");
  });

  it("exporta RapierWrapper como named export", async () => {
    const mod = await import("../rapier-wrapper");
    expect(typeof mod.RapierWrapper).toBe("function");
  });
});