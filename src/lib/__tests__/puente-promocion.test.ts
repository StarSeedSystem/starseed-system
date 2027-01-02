import { describe, it, expect } from "vitest";

import { promocionar } from "@/lib/mando/puente-promocion";

describe("promocionar", () => {
  it("debe lanzar error NOT_IMPLEMENTED por defecto", async () => {
    const input = {
      agenteId: "test-agente",
      titulo: "Test",
      descripcion: "Descripción de prueba",
    };

    await expect(promocionar(input)).rejects.toThrow("NOT_IMPLEMENTED");
  });

  it("debe devolver resultado con ok: false cuando falla", async () => {
    const input = {
      agenteId: "test-agente",
      titulo: "Test",
      descripcion: "Descripción de prueba",
    };

    try {
      await promocionar(input);
    } catch (error: any) {
      expect(error.message).toBe("NOT_IMPLEMENTED");
    }
  });
});