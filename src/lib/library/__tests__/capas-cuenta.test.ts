// src/lib/library/__tests__/capas-cuenta.test.ts
import { describe, it, expect, vi } from "vitest";
import { validarManifiesto, fetchCapasCuenta } from "../capas-cuenta";
import * as entityState from "@/lib/sync/entity-state";

// Mock de entity-state para probar la lógica sin red
vi.mock("@/lib/sync/entity-state", () => ({
  getEntityState: vi.fn(),
  setEntityState: vi.fn(),
}));

describe("capas-cuenta", () => {
  it("valida manifiesto correctamente", () => {
    expect(validarManifiesto({ categorias: [] })).toBe(true);
    expect(validarManifiesto({})).toBe(false);
    expect(validarManifiesto(null)).toBe(false);
  });

  it("obtiene capas registradas", async () => {
    const mockCapas = [{ id: "1", nombre: "Test", manifiestoUrl: "", tipo: "maggabox", ultimaSinc: "" }];
    vi.mocked(entityState.getEntityState).mockResolvedValue({
      value: mockCapas,
      rev: 1,
      updated_at: "2026-12-08T00:00:00Z",
      device_id: "test-device",
    });

    const capas = await fetchCapasCuenta("user-123");
    expect(capas).toEqual(mockCapas);
  });
});
