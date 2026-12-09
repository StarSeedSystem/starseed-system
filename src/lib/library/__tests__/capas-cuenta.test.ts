/// <reference types="vitest" />
// @vitest-environment jsdom

import { describe, it, expect, beforeEach } from "vitest";
import { registrarCapaPorCuenta, obtenerCapasPorCuenta, fusionarCapasDesde, calcularInsignias, type CapaPuntero } from "../capas-cuenta";

// Mock de window.localStorage para el entorno de test (Node)
const mockStorage: Record<string, string> = {};

beforeEach(() => {
  // Limpiar storage mock antes de cada test
  Object.keys(mockStorage).forEach((k) => delete mockStorage[k]);
  // Restablecer storage mock antes de cada test
  Object.defineProperty(window, "localStorage", {
    value: {
      getItem: (key: string) => mockStorage[key] || null,
      setItem: (key: string, value: string) => { mockStorage[key] = value; },
      removeItem: (key: string) => { delete mockStorage[key]; },
      clear: () => { Object.keys(mockStorage).forEach((k) => delete mockStorage[k]); },
    },
    writable: true,
    configurable: true,
  });
});

describe("capas-cuenta", () => {
  const uidTest = "test-uid-123";

  describe("registrarCapaPorCuenta", () => {
    it("debe registrar una capa por cuenta y devolver ok=true", () => {
      const capa: CapaPuntero = {
        id: "prod-starseed-001",
        nombre: "Producción StarSeed",
        nodo: "maggabox",
        manifiestoRuta: "capas_privadas/maggasukha/produccion-starseed/manifiesto.json",
        idCarpetaDrive: "1VdO_wGAMjJM4bGoIRIF_WovlZyYMuwqY",
        canalMetaGenesis: "Producción audiovisual · diseño",
      };

      const result = registrarCapaPorCuenta(uidTest, capa);
      expect(result.ok).toBe(true);
    });

    it("no debe duplicar una capa ya registrada", () => {
      const capa: CapaPuntero = {
        id: "prod-starseed-001",
        nombre: "Producción StarSeed",
        nodo: "maggabox",
        manifiestoRuta: "capas_privadas/maggasukha/produccion-starseed/manifiesto.json",
        idCarpetaDrive: "1VdO_wGAMjJM4bGoIRIF_WovlZyYMuwqY",
        canalMetaGenesis: "Producción audiovisual · diseño",
      };

      registrarCapaPorCuenta(uidTest, capa);
      const result = registrarCapaPorCuenta(uidTest, capa);
      expect(result.ok).toBe(true);
    });

    it("debe registrar capas diferentes sin conflictos", () => {
      const capa1: CapaPuntero = {
        id: "prod-starseed-001",
        nombre: "Producción StarSeed",
        nodo: "maggabox",
        manifiestoRuta: "capas_privadas/maggasukha/produccion-starseed/manifiesto.json",
        idCarpetaDrive: "1VdO_wGAMjJM4bGoIRIF_WovlZyYMuwqY",
        canalMetaGenesis: "Producción audiovisual · diseño",
      };
      const capa2: CapaPuntero = {
        id: "area-platicas-001",
        nombre: "Pláticas y Videos",
        nodo: "maggabox",
        manifiestoRuta: "capas_privadas/maggasukha/platicas-videos/manifiesto.json",
        idCarpetaDrive: "drive-2",
        canalMetaGenesis: "Producción audiovisual · diseño",
      };

      registrarCapaPorCuenta(uidTest, capa1);
      const result = registrarCapaPorCuenta(uidTest, capa2);
      expect(result.ok).toBe(true);
    });
  });

  describe("obtenerCapasPorCuenta", () => {
    it("devolver array vacío cuando no hay capas registradas", () => {
      const result = obtenerCapasPorCuenta(uidTest);
      expect(result).toEqual([]);
    });

    it("debe devolver las capas registradas", () => {
      const capa: CapaPuntero = {
        id: "prod-starseed-001",
        nombre: "Producción StarSeed",
        nodo: "maggabox",
        manifiestoRuta: "capas_privadas/maggasukha/produccion-starseed/manifiesto.json",
        idCarpetaDrive: "1VdO_wGAMjJM4bGoIRIF_WovlZyYMuwqY",
        canalMetaGenesis: "Producción audiovisual · diseño",
      };

      registrarCapaPorCuenta(uidTest, capa);
      const result = obtenerCapasPorCuenta(uidTest);
      expect(result).toHaveLength(1);
      expect(result[0].id).toBe("prod-starseed-001");
      expect(result[0].nombre).toBe("Producción StarSeed");
    });
  });

  describe("fusionarCapasDesde", () => {
    it("debe fusionar capas desde nodo", () => {
      registrarCapaPorCuenta(uidTest, {
        id: "prod-starseed-001",
        nombre: "Producción StarSeed",
        nodo: "maggabox",
        manifiestoRuta: "capas_privadas/maggasukha/produccion-starseed/manifiesto.json",
        idCarpetaDrive: "1VdO_wGAMjJM4bGoIRIF_WovlZyYMuwqY",
        canalMetaGenesis: "Producción audiovisual · diseño",
      });

      const result = fusionarCapasDesde(uidTest, "nodo");
      expect(result.ok).toBe(true);
      expect(result.capas).toHaveLength(1);
    });

    it("debe fusionar capas desde drive", () => {
      registrarCapaPorCuenta(uidTest, {
        id: "prod-starseed-001",
        nombre: "Producción StarSeed",
        nodo: "maggabox",
        manifiestoRuta: "capas_privadas/maggasukha/produccion-starseed/manifiesto.json",
        idCarpetaDrive: "1VdO_wGAMjJM4bGoIRIF_WovlZyYMuwqY",
        canalMetaGenesis: "Producción audiovisual · diseño",
      });

      const result = fusionarCapasDesde(uidTest, "drive");
      expect(result.ok).toBe(true);
      expect(result.capas).toHaveLength(1);
    });

    it("debe fallar con origen no válido", () => {
      const result = fusionarCapasDesde(uidTest, "invalid" as any);
      expect(result.ok).toBe(false);
      expect(result.capas).toEqual([]);
      expect(result.motivo).toBe("Origen no válido");
    });
  });

  describe("calcularInsignias", () => {
    it("debe devolver 'fuera-de-linea' cuando nodo y drive no están disponibles", () => {
      const capa: CapaPuntero = {
        id: "test-001",
        nombre: "Test",
        nodo: "maggabox",
        manifiestoRuta: "manifiesto.json",
        idCarpetaDrive: "drive-1",
        canalMetaGenesis: "test",
      };

      const result = calcularInsignias(capa, false, false);
      expect(result).toBe("fuera-de-linea");
    });

    it("debe devolver 'ambos' cuando nodo y drive están disponibles", () => {
      const capa: CapaPuntero = {
        id: "test-001",
        nombre: "Test",
        nodo: "maggabox",
        manifiestoRuta: "manifiesto.json",
        idCarpetaDrive: "drive-1",
        canalMetaGenesis: "test",
      };

      const result = calcularInsignias(capa, true, true);
      expect(result).toBe("ambos");
    });

    it("debe devolver 'maggabox' cuando solo nodo está disponible", () => {
      const capa: CapaPuntero = {
        id: "test-001",
        nombre: "Test",
        nodo: "maggabox",
        manifiestoRuta: "manifiesto.json",
        idCarpetaDrive: "drive-1",
        canalMetaGenesis: "test",
      };

      const result = calcularInsignias(capa, true, false);
      expect(result).toBe("maggabox");
    });

    it("debe devolver 'drive' cuando solo drive está disponible", () => {
      const capa: CapaPuntero = {
        id: "test-001",
        nombre: "Test",
        nodo: "maggabox",
        manifiestoRuta: "manifiesto.json",
        idCarpetaDrive: "drive-1",
        canalMetaGenesis: "test",
      };

      const result = calcularInsignias(capa, false, true);
      expect(result).toBe("drive");
    });
  });
});
