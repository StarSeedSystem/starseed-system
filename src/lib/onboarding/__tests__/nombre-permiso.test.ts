import { describe, expect, it } from "vitest";
import { nombrarBotonPermiso } from "@/lib/onboarding/nombre-permiso";

describe("nombrarBotonPermiso", () => {
  it("dice qué permiso se pide, empezando por el texto visible", () => {
    expect(nombrarBotonPermiso("Micrófono", false)).toBe("Permitir: Micrófono");
    expect(nombrarBotonPermiso("Cámara", false)).toBe("Permitir: Cámara");
  });

  it("dice qué permiso está ya concedido", () => {
    expect(nombrarBotonPermiso("Ubicación", true)).toBe("Concedido: Ubicación");
  });
});
