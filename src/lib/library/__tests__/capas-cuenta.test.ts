import { describe, it, expect, vi, beforeEach } from "vitest";
import type { Capa } from "../capas-cuenta";

// Mocks globales levantados por vitest al inicio
vi.mock("@/lib/sync/entity-state", () => ({
  currentUserRef: () => Promise.resolve(null),
  getEntityState: () => Promise.resolve(null),
  setEntityState: () => Promise.resolve({ row: null, error: null }),
  subscribeEntityState: () => () => {},
}));

vi.mock("@/lib/storage/carpetas-remotas", () => ({
  tokenVigente: () => Promise.resolve(null),
  listarCarpetasRemotas: () => Promise.resolve([]),
}));

describe("capas-cuenta", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("listarMisCapas", () => {
    it("devuelve array vacío sin usuario autenticado", async () => {
      // currentUserRef ya retorna null por defecto en el mock global

      // Usamos la función importada directamente (no dinámicamente)
      const { listarMisCapas } = await import("../capas-cuenta");
      const capas = await listarMisCapas();

      expect(capas).toEqual([]);
    });

    it("devuelve capas de ejemplo cuando hay usuario pero no hay datos guardados", async () => {
      // Sobreescribemos currentUserRef para que retorne un usuario
      const mockUserRef = { kind: "user" as const, id: "user-123" };
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (vi.mocked as any)(import("@/lib/sync/entity-state").currentUserRef).mockResolvedValue(mockUserRef);

      const { listarMisCapas } = await import("../capas-cuenta");
      const capas = await listarMisCapas();

      // Cuando hay usuario pero no hay datos en entity_state, devuelve CAPAS_EJEMPLO
      expect(capas).toHaveLength(1);
      expect(capas[0].nombre).toBe("Producción StarSeed");
    });

    it("devuelve las capas guardadas en entity_state", async () => {
      const mockCapas: Capa[] = [
        {
          id: "capa-1",
          nombre: "Proyecto X",
          nodo: "maggabox",
          nodoOnline: true,
          origen: "maggabox",
          ruta: "proyectos/proyecto-x",
          canales: ["Diseño"],
          driveFolderId: "123",
          estado: "online",
        },
      ];

      // Sobreescribimos getEntityState para que devuelva los mockCapas
      const mockGetEntityState = (vi.mocked as any)(import("@/lib/sync/entity-state").getEntityState);
      mockGetEntityState.mockResolvedValue({
        value: mockCapas,
        rev: 1,
        updated_at: "2026-12-01T00:00:00Z",
        device_id: "device-1",
      });

      const { listarMisCapas } = await import("../capas-cuenta");
      const capas = await listarMisCapas();

      expect(capas).toHaveLength(1);
      expect(capas[0].nombre).toBe("Proyecto X");
    });

    it("devuelve array vacío sin usuario autenticado", async () => {
      // currentUserRef ya retorna null por defecto en el mock global

      const { listarMisCapas } = await import("../capas-cuenta");
      const capas = await listarMisCapas();

      expect(capas).toEqual([]);
    });
  });
});