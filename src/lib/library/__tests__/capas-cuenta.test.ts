import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import type { CapaCuenta, CapaCuentaPuntero, CapasCuentaDoc, NodoCapa } from "../capas-cuenta";
import {
  CAPAS_CUENTA_KEY,
  CAPA_PRODUCCION_STARSEED,
  defaultCapasCuentaDoc,
  normalizeCapasCuentaDoc,
  punteroProduccionStarSeed,
  capasValidas,
  capaTieneNodo,
  capaTieneDrive,
  obtenerCapasActivas,
  obtenerCapaPorId,
  fusionarCapasCuenta,
} from "../capas-cuenta";

describe("capas-cuenta", () => {
  describe("CAPAS_CUENTA_KEY", () => {
    it("debe ser 'library-capas'", () => {
      expect(CAPAS_CUENTA_KEY).toBe("library-capas");
    });
  });

  describe("CAPA_PRODUCCION_STARSEED", () => {
    it("debe tener el id correcto", () => {
      expect(CAPA_PRODUCCION_STARSEED.id).toBe("produccion-starseed");
    });

    it("debe tener el nombre correcto", () => {
      expect(CAPA_PRODUCCION_STARSEED.nombre).toBe("Producción StarSeed");
    });

    it("debe apuntar al nodo maggabox", () => {
      expect(CAPA_PRODUCCION_STARSEED.nodo).toBe("maggabox");
    });

    it("debe tener la ruta correcta en la Maggabox", () => {
      expect(CAPA_PRODUCCION_STARSEED.ruta).toBe("capas_privadas/maggasukha/produccion-starseed");
    });

    it("debe tener el id de carpeta de Drive correcto", () => {
      expect(CAPA_PRODUCCION_STARSEED.driveRootId).toBe("1VdO_wGAMjJM4bGoIRIF_WovlZyYMuwqY");
    });

    it("debe tener el canal correcto", () => {
      expect(CAPA_PRODUCCION_STARSEED.canal).toBe("Producción audiovisual · diseño");
    });

    it("debe estar activa por defecto", () => {
      expect(CAPA_PRODUCCION_STARSEED.activa).toBe(true);
    });

    it("debe ser de solo lectura para la Protomolécula (propuesta)", () => {
      expect(CAPA_PRODUCCION_STARSEED.propuesta).toBe(false);
    });
  });

  describe("defaultCapasCuentaDoc", () => {
    it("debe devolver un documento con la capa de producción semilla", () => {
      const doc = defaultCapasCuentaDoc();
      expect(doc.capas).toHaveLength(1);
      expect(doc.capas[0].id).toBe("produccion-starseed");
      expect(doc.version).toBe(1);
      expect(typeof doc.actualizado).toBe("string");
    });

    it("debe incluir la semilla de Producción StarSeed", () => {
      const doc = defaultCapasCuentaDoc();
      const capa = doc.capas[0];
      expect(capa.nombre).toBe("Producción StarSeed");
      expect(capa.nodo).toBe("maggabox");
      expect(capa.ruta).toBe("capas_privadas/maggasukha/produccion-starseed");
      expect(capa.driveRootId).toBe("1VdO_wGAMjJM4bGoIRIF_WovlZyYMuwqY");
      expect(capa.canal).toBe("Producción audiovisual · diseño");
    });
  });

  describe("normalizeCapasCuentaDoc", () => {
    it("debe devolver el default si la entrada es null", () => {
      const doc = normalizeCapasCuentaDoc(null);
      expect(doc.capas).toHaveLength(1);
      expect(doc.version).toBe(1);
    });

    it("debe devolver el default si la entrada es undefined", () => {
      const doc = normalizeCapasCuentaDoc(undefined);
      expect(doc.capas).toHaveLength(1);
    });

    it("debe normalizar un documento válido", () => {
      const input = {
        capas: [
          {
            id: "test-capa",
            nombre: "Test Capa",
            nodo: "maggabox" as NodoCapa,
            ruta: "test/ruta",
            driveRootId: "drive-123",
            canal: "Test Canal",
            activa: true,
            propuesta: false,
          },
        ],
        version: 1,
        actualizado: "2024-01-01T00:00:00.000Z",
      };
      const doc = normalizeCapasCuentaDoc(input);
      expect(doc.capas).toHaveLength(1);
      expect(doc.capas[0].id).toBe("test-capa");
      expect(doc.version).toBe(1);
    });

    it("debe filtrar capas sin id", () => {
      const input = {
        capas: [
          { id: "valida", nombre: "Válida", nodo: "maggabox" as NodoCapa, ruta: "ruta", driveRootId: "drive", canal: "canal", activa: true, propuesta: false },
          { nombre: "Sin ID", nodo: "maggabox" as NodoCapa, ruta: "ruta", driveRootId: "drive", canal: "canal", activa: true, propuesta: false },
        ],
        version: 1,
        actualizado: "2024-01-01T00:00:00.000Z",
      } as Partial<CapasCuentaDoc>;
      const doc = normalizeCapasCuentaDoc(input);
      expect(doc.capas).toHaveLength(1);
      expect(doc.capas[0].id).toBe("valida");
    });

    it("debe asegurar que version sea al menos 1", () => {
      const input = {
        capas: [{ id: "test", nombre: "Test", nodo: "maggabox" as NodoCapa, ruta: "ruta", driveRootId: "drive", canal: "canal", activa: true, propuesta: false }],
        version: 0,
        actualizado: "2024-01-01T00:00:00.000Z",
      };
      const doc = normalizeCapasCuentaDoc(input);
      expect(doc.version).toBe(1);
    });
  });

  describe("punteroProduccionStarSeed", () => {
    it("debe devolver el puntero semilla", () => {
      const puntero = punteroProduccionStarSeed();
      expect(puntero.id).toBe("produccion-starseed");
      expect(puntero.nombre).toBe("Producción StarSeed");
      expect(puntero.nodo).toBe("maggabox");
      expect(puntero.ruta).toBe("capas_privadas/maggasukha/produccion-starseed");
      expect(puntero.driveRootId).toBe("1VdO_wGAMjJM4bGoIRIF_WovlZyYMuwqY");
      expect(puntero.canal).toBe("Producción audiovisual · diseño");
      expect(puntero.activa).toBe(true);
      expect(puntero.propuesta).toBe(false);
    });
  });

  describe("capasValidas", () => {
    it("debe devolver true para un array con capas válidas", () => {
      const capas: CapaCuenta[] = [
        { id: "1", nombre: "Capa 1", nodo: "maggabox" as NodoCapa, ruta: "ruta1", driveRootId: "drive1", canal: "canal1", activa: true, propuesta: false },
        { id: "2", nombre: "Capa 2", nodo: "drive" as NodoCapa, ruta: "ruta2", driveRootId: "drive2", canal: "canal2", activa: true, propuesta: true },
      ];
      expect(capasValidas(capas)).toBe(true);
    });

    it("debe devolver false si una capa no tiene id", () => {
      const capas = [
        { id: "1", nombre: "Capa 1", nodo: "maggabox" as NodoCapa, ruta: "ruta1", driveRootId: "drive1", canal: "canal1", activa: true, propuesta: false },
        { nombre: "Capa 2", nodo: "drive" as NodoCapa, ruta: "ruta2", driveRootId: "drive2", canal: "canal2", activa: true, propuesta: true },
      ] as CapaCuenta[];
      expect(capasValidas(capas)).toBe(false);
    });

    it("debe devolver false para array vacío", () => {
      expect(capasValidas([])).toBe(false);
    });

    it("debe devolver false si no es un array", () => {
      expect(capasValidas(null as unknown as CapaCuenta[])).toBe(false);
      expect(capasValidas(undefined as unknown as CapaCuenta[])).toBe(false);
    });
  });

  describe("capaTieneNodo", () => {
    it("debe devolver true si la capa tiene nodo", () => {
      const capa: CapaCuenta = { id: "1", nombre: "Test", nodo: "maggabox", ruta: "ruta", driveRootId: "drive", canal: "canal", activa: true, propuesta: false };
      expect(capaTieneNodo(capa)).toBe(true);
    });

    it("debe devolver false si la capa no tiene nodo", () => {
      const capa: CapaCuenta = { id: "1", nombre: "Test", nodo: "" as NodoCapa, ruta: "ruta", driveRootId: "drive", canal: "canal", activa: true, propuesta: false };
      expect(capaTieneNodo(capa)).toBe(false);
    });
  });

  describe("capaTieneDrive", () => {
    it("debe devolver true si la capa tiene driveRootId", () => {
      const capa: CapaCuenta = { id: "1", nombre: "Test", nodo: "maggabox", ruta: "ruta", driveRootId: "drive-123", canal: "canal", activa: true, propuesta: false };
      expect(capaTieneDrive(capa)).toBe(true);
    });

    it("debe devolver false si la capa no tiene driveRootId", () => {
      const capa: CapaCuenta = { id: "1", nombre: "Test", nodo: "maggabox", ruta: "ruta", driveRootId: "", canal: "canal", activa: true, propuesta: false };
      expect(capaTieneDrive(capa)).toBe(false);
    });
  });

  describe("obtenerCapasActivas", () => {
    it("debe filtrar solo capas activas", () => {
      const capas: CapaCuenta[] = [
        { id: "1", nombre: "Activa", nodo: "maggabox" as NodoCapa, ruta: "r1", driveRootId: "d1", canal: "c1", activa: true, propuesta: false },
        { id: "2", nombre: "Inactiva", nodo: "drive" as NodoCapa, ruta: "r2", driveRootId: "d2", canal: "c2", activa: false, propuesta: false },
        { id: "3", nombre: "Otra activa", nodo: "maggabox" as NodoCapa, ruta: "r3", driveRootId: "d3", canal: "c3", activa: true, propuesta: true },
      ];
      const activas = obtenerCapasActivas(capas);
      expect(activas).toHaveLength(2);
      expect(activas.map((c) => c.id)).toEqual(["1", "3"]);
    });

    it("debe devolver array vacío si no hay capas activas", () => {
      const capas: CapaCuenta[] = [
        { id: "1", nombre: "Inactiva", nodo: "maggabox" as NodoCapa, ruta: "r1", driveRootId: "d1", canal: "c1", activa: false, propuesta: false },
      ];
      expect(obtenerCapasActivas(capas)).toHaveLength(0);
    });
  });

  describe("obtenerCapaPorId", () => {
    const capas: CapaCuenta[] = [
      { id: "produccion-starseed", nombre: "Producción StarSeed", nodo: "maggabox" as NodoCapa, ruta: "capas_privadas/maggasukha/produccion-starseed", driveRootId: "1VdO_wGAMjJM4bGoIRIF_WovlZyYMuwqY", canal: "Producción audiovisual · diseño", activa: true, propuesta: false },
      { id: "otra-capa", nombre: "Otra Capa", nodo: "drive" as NodoCapa, ruta: "otra/ruta", driveRootId: "drive-456", canal: "Otro Canal", activa: true, propuesta: true },
    ];

    it("debe encontrar una capa por su id", () => {
      const capa = obtenerCapaPorId(capas, "produccion-starseed");
      expect(capa).not.toBeNull();
      expect(capa?.nombre).toBe("Producción StarSeed");
    });

    it("debe devolver null si no existe el id", () => {
      const capa = obtenerCapaPorId(capas, "inexistente");
      expect(capa).toBeNull();
    });
  });

  describe("fusionarCapasCuenta", () => {
    it("debe fusionar dos documentos manteniendo la más reciente por id", () => {
      const docA: CapasCuentaDoc = {
        capas: [
          { id: "capa-1", nombre: "Capa 1", nodo: "maggabox" as NodoCapa, ruta: "r1", driveRootId: "d1", canal: "c1", activa: true, propuesta: false },
          { id: "capa-2", nombre: "Capa 2 antigua", nodo: "drive" as NodoCapa, ruta: "r2", driveRootId: "d2", canal: "c2", activa: true, propuesta: false },
        ],
        version: 1,
        actualizado: "2024-01-01T00:00:00.000Z",
      };

      const docB: CapasCuentaDoc = {
        capas: [
          { id: "capa-2", nombre: "Capa 2 nueva", nodo: "drive" as NodoCapa, ruta: "r2-nueva", driveRootId: "d2-nueva", canal: "c2", activa: true, propuesta: false },
          { id: "capa-3", nombre: "Capa 3", nodo: "maggabox" as NodoCapa, ruta: "r3", driveRootId: "d3", canal: "c3", activa: true, propuesta: true },
        ],
        version: 1,
        actualizado: "2024-01-02T00:00:00.000Z",
      };

      const fusionado = fusionarCapasCuenta(docA, docB);
      expect(fusionado.capas).toHaveLength(3);
      const capa2 = fusionado.capas.find((c) => c.id === "capa-2");
      expect(capa2?.nombre).toBe("Capa 2 nueva"); // docB es más reciente
      expect(fusionado.version).toBe(1);
    });

    it("debe manejar documento nulo como segundo argumento", () => {
      const docA: CapasCuentaDoc = {
        capas: [{ id: "capa-1", nombre: "Capa 1", nodo: "maggabox" as NodoCapa, ruta: "r1", driveRootId: "d1", canal: "c1", activa: true, propuesta: false }],
        version: 1,
        actualizado: "2024-01-01T00:00:00.000Z",
      };

      const fusionado = fusionarCapasCuenta(docA, null);
      expect(fusionado.capas).toHaveLength(1);
      expect(fusionado.capas[0].id).toBe("capa-1");
    });
  });
});
