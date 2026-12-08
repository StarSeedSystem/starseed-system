import { describe, it, expect, vi, afterEach } from "vitest";
import {
  fetchCapasCuenta,
  agregarCapa,
  eliminarCapa,
  actualizarUltimaSinc,
  obtenerEstadoOrigen,
  escalaIdentidad,
  obtenerIconoSegunEstado,
  type PunteroCapa,
} from "../capas-cuenta";
import { getEntityState, setEntityState } from "@/lib/sync/entity-state";

vi.mock("@/lib/sync/entity-state", () => ({
  getEntityState: vi.fn(),
  setEntityState: vi.fn(),
  subscribeEntityState: vi.fn(),
  currentUserRef: vi.fn(),
}));

vi.mock("../manifiesto-capa", () => ({
  validarManifiestoCapa: vi.fn().mockResolvedValue({ valido: true, errores: [] }),
  obtenerEstadoOrigen: vi.fn((puntero: PunteroCapa) => {
    if (puntero.nodo && puntero.driveFolderId) return "ambas";
    if (puntero.nodo) return "maggabox";
    if (puntero.driveFolderId) return "drive";
    return "difiere";
  }),
  obtenerEstadoCapa: vi.fn(async (puntero: PunteroCapa, estadoConexion: { nodoEnLinea: boolean; driveConectado: boolean }) => {
    const fuente = puntero.nodo && puntero.driveFolderId ? "ambas" : puntero.nodo ? "maggabox" : puntero.driveFolderId ? "drive" : "difiere";
    let conectado = false;
    if (fuente === "ambas") conectado = estadoConexion.nodoEnLinea && estadoConexion.driveConectado;
    else if (fuente === "maggabox") conectado = estadoConexion.nodoEnLinea;
    else if (fuente === "drive") conectado = estadoConexion.driveConectado;

    return {
      conectado,
      fuente,
      error: conectado ? undefined : puntero.nodo ? "Nodo fuera de línea" : "Sesión de Drive caducada",
    };
  }),
  escalaIdentidad: vi.fn((tipo: "maggabox" | "drive" | "ambas") => {
    if (tipo === "maggabox") return "Maggabox · en línea";
    if (tipo === "drive") return "Drive · sincronizado";
    if (tipo === "ambas") return "Maggabox · Drive · en línea";
    return "sin conexión";
  }),
  obtenerIconoSegunEstado: vi.fn((conectado: boolean, error?: string) => {
    if (error) return "❌";
    if (conectado) return "✅";
    return "⏳";
  }),
  ManifiestoCapa: {} as any,
  EstadoCapa: {} as any,
  EstadoConexionCapa: {} as any,
}));

afterEach(() => {
  vi.clearAllMocks();
});

describe("capas-cuenta", () => {
  describe("fetchCapasCuenta", () => {
    it("devuelve capas procesadas con tipo correcto para maggabox", async () => {
      const mockPunteros: PunteroCapa[] = [
        { id: "capa-1", nombre: "Proyecto A", nodo: "maggabox-node", manifiestoUrl: "https://example.com/capas/capas-cuenta-1.json" },
      ];

      vi.mocked(getEntityState).mockResolvedValue({ value: mockPunteros, rev: 1, updated_at: "2024-01-01", device_id: null });

      const result = await fetchCapasCuenta("user-123");

      expect(result).toHaveLength(1);
      expect(result[0].id).toBe("capa-1");
      expect(result[0].nombre).toBe("Proyecto A");
      expect(result[0].tipo).toBe("maggabox");
      expect(result[0].manifiestoUrl).toBe("https://example.com/capas/capas-cuenta-1.json");
      expect(result[0].ultimaSinc).toBeDefined();
    });

    it("devuelve capas con tipo 'drive' cuando solo hay driveFolderId", async () => {
      const mockPunteros: PunteroCapa[] = [
        { id: "capa-2", nombre: "Drive Layer", driveFolderId: "folder-123", manifiestoUrl: "https://example.com/drive.json" },
      ];

      vi.mocked(getEntityState).mockResolvedValue({ value: mockPunteros, rev: 1, updated_at: "2024-01-01", device_id: null });

      const result = await fetchCapasCuenta("user-456");

      expect(result[0].tipo).toBe("drive");
    });

    it("devuelve capas con tipo 'ambas' cuando hay nodo y drive", async () => {
      const mockPunteros: PunteroCapa[] = [
        { id: "capa-3", nombre: "Dual Layer", nodo: "maggabox-node", driveFolderId: "folder-456", manifiestoUrl: "https://example.com/dual.json" },
      ];

      vi.mocked(getEntityState).mockResolvedValue({ value: mockPunteros, rev: 1, updated_at: "2024-01-01", device_id: null });

      const result = await fetchCapasCuenta("user-789");

      expect(result[0].tipo).toBe("ambas");
    });

    it("devuelve capas con tipo 'difiere' cuando no hay origen", async () => {
      const mockPunteros: PunteroCapa[] = [{ id: "capa-4", nombre: "Offline Layer" }];

      vi.mocked(getEntityState).mockResolvedValue({ value: mockPunteros, rev: 1, updated_at: "2024-01-01", device_id: null });

      const result = await fetchCapasCuenta("user-101");

      expect(result[0].tipo).toBe("difiere");
    });

    it("asigna últimaSinc por defecto cuando no está presente", async () => {
      const mockPunteros: PunteroCapa[] = [{ id: "capa-5", nombre: "Sin Sync" }];

      vi.mocked(getEntityState).mockResolvedValue({ value: mockPunteros, rev: 1, updated_at: "2024-01-01", device_id: null });

      const result = await fetchCapasCuenta("user-102");

      expect(result[0].ultimaSinc).toBeDefined();
      expect(() => new Date(result[0].ultimaSinc).toISOString()).not.toThrow();
    });

    it("devuelve array vacío cuando no hay capas", async () => {
      vi.mocked(getEntityState).mockResolvedValue({ value: [], rev: 0, updated_at: "", device_id: null });

      const result = await fetchCapasCuenta("user-103");

      expect(result).toEqual([]);
    });

    it("devuelve array vacío cuando no hay valor en entity_state", async () => {
      vi.mocked(getEntityState).mockResolvedValue(null);

      const result = await fetchCapasCuenta("user-104");

      expect(result).toEqual([]);
    });
  });

  describe("agregarCapa", () => {
    it("añade una nueva capa", async () => {
      const mockCapas: PunteroCapa[] = [{ id: "existente", nombre: "Existing" }];

      vi.mocked(getEntityState).mockResolvedValue({ value: mockCapas, rev: 1, updated_at: "2024-01-01", device_id: null });
      vi.mocked(setEntityState).mockResolvedValue({ value: mockCapas, rev: 2, updated_at: "2024-01-02", device_id: null });

      await agregarCapa("user-123", { id: "nueva", nombre: "Nueva Capa", nodo: "maggabox" });

      expect(setEntityState).toHaveBeenCalled();
      const callArgs = (setEntityState as ReturnType<typeof vi.fn>).mock.calls[0][2];
      expect(callArgs).toHaveLength(2);
      expect(callArgs[1].id).toBe("nueva");
    });

    it("no duplica capas con el mismo id", async () => {
      const mockCapas: PunteroCapa[] = [{ id: "capa-1", nombre: "Existente" }];

      vi.mocked(getEntityState).mockResolvedValue({ value: mockCapas, rev: 1, updated_at: "2024-01-01", device_id: null });

      await agregarCapa("user-123", { id: "capa-1", nombre: "Duplicada" });

      expect(setEntityState).not.toHaveBeenCalled();
    });
  });

  describe("eliminarCapa", () => {
    it("elimina una capa existente", async () => {
      const mockCapas: PunteroCapa[] = [
        { id: "capa-1", nombre: "Mantener" },
        { id: "capa-2", nombre: "Eliminar" },
      ];

      vi.mocked(getEntityState).mockResolvedValue({ value: mockCapas, rev: 1, updated_at: "2024-01-01", device_id: null });
      vi.mocked(setEntityState).mockResolvedValue({ value: [], rev: 2, updated_at: "2024-01-02", device_id: null });

      await eliminarCapa("user-123", "capa-2");

      const callArgs = (setEntityState as ReturnType<typeof vi.fn>).mock.calls[0][2];
      expect(callArgs).toHaveLength(1);
      expect(callArgs[0].id).toBe("capa-1");
    });
  });

  describe("actualizarUltimaSinc", () => {
    it("actualiza el timestamp de sincronización", async () => {
      const mockCapas: PunteroCapa[] = [{ id: "capa-1", nombre: "Test", ultimaSinc: "2024-01-01" }];

      vi.mocked(getEntityState).mockResolvedValue({ value: mockCapas, rev: 1, updated_at: "2024-01-01", device_id: null });
      vi.mocked(setEntityState).mockResolvedValue({ value: [], rev: 2, updated_at: "2024-01-02", device_id: null });

      await actualizarUltimaSinc("user-123", "capa-1", "2024-12-08T10:00:00.000Z");

      const callArgs = (setEntityState as ReturnType<typeof vi.fn>).mock.calls[0][2];
      expect(callArgs[0].ultimaSinc).toBe("2024-12-08T10:00:00.000Z");
    });
  });

  describe("obtenerEstadoOrigen", () => {
    it("devuelve 'ambas' cuando hay nodo y drive", () => {
      const puntero = { id: "1", nombre: "Capa", nodo: "maggabox", driveFolderId: "folder123" };
      expect(obtenerEstadoOrigen(puntero)).toBe("ambas");
    });

    it("devuelve 'maggabox' cuando solo hay nodo", () => {
      const puntero = { id: "1", nombre: "Capa", nodo: "maggabox" };
      expect(obtenerEstadoOrigen(puntero)).toBe("maggabox");
    });

    it("devuelve 'drive' cuando solo hay drive", () => {
      const puntero = { id: "1", nombre: "Capa", driveFolderId: "folder123" };
      expect(obtenerEstadoOrigen(puntero)).toBe("drive");
    });

    it("devuelve 'difiere' cuando no hay origen", () => {
      const puntero = { id: "1", nombre: "Capa" };
      expect(obtenerEstadoOrigen(puntero)).toBe("difiere");
    });
  });

  describe("escalaIdentidad", () => {
    it("devuelve etiqueta correcta para maggabox", () => {
      expect(escalaIdentidad("maggabox")).toBe("Maggabox · en línea");
    });

    it("devuelve etiqueta correcta para drive", () => {
      expect(escalaIdentidad("drive")).toBe("Drive · sincronizado");
    });

    it("devuelve etiqueta correcta para ambas", () => {
      expect(escalaIdentidad("ambas")).toBe("Maggabox · Drive · en línea");
    });
  });

  describe("obtenerIconoSegunEstado", () => {
    it("devuelve ✅ cuando está conectado", () => {
      expect(obtenerIconoSegunEstado(true)).toBe("✅");
    });

    it("devuelve ❌ cuando hay error", () => {
      expect(obtenerIconoSegunEstado(false, "error")).toBe("❌");
    });

    it("devuelve ⏳ cuando no está conectado y no hay error", () => {
      expect(obtenerIconoSegunEstado(false)).toBe("⏳");
    });
  });
});