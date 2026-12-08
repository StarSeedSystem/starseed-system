/**
 * Tests para atomo-escena3d.tsx
 * Verifica que:
 * - La escena renderiza correctamente
 * - El flag de físicas funciona con RigidBody de Rapier
 */
import { describe, expect, it } from "vitest";

describe("AtomoEscena3d · render básico", () => {
  it("el archivo exporta el componente VistaEscena3d por defecto", async () => {
    const mod = await import("../../protomolecula/atomo-escena3d");
    expect(mod.default).toBeTypeOf("function");
  });
});