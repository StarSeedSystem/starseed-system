import { describe, it, expect } from "vitest";
import {
  obtenerCapasCuenta,
  registrarCapa,
  obtenerCapaPorId,
  eliminarCapa,
  tieneCapa,
  filtrarCapasPorNodo,
  estaSinRed,
  crearCapaProduccion,
  CAPA_PRODUCCION_ID,
} from "../capas-cuenta";
import type { CapaProduccionPuntero, CapasCuentaState } from "../capas-cuenta";

describe("capas-cuenta", () => {
  describe("obtenerCapasCuenta", () => {
    it("debe devolver un estado vacío sin sesión", () => {
      const result = obtenerCapasCuenta("test-user");
      return result.then((r) => {
        expect(r).toEqual({ capas: [] });
      });
    });
  });

  describe("registrarCapa", () => {
    it("debe registrar una nueva capa", () => {
      const initialState: CapasCuentaState = { capas: [] };
      const nuevaCapa: CapaProduccionPuntero = {
        id: "capa-1",
        nombre: "Producción StarSeed",
        nodo: "maggabox",
        rutaRelativa: "capas_privadas/maggasukha/produccion-starseed",
        driveId: "1VdO_wGAMjJM4bGoIRIF_WovlZyYMuwqY",
        canalMetaGenesis: "Producción audiovisual · diseño",
      };

      const result = registrarCapa(initialState, nuevaCapa);
      expect(result).toEqual({
        capas: [nuevaCapa],
      });
    });

    it("debe actualizar una capa existente", () => {
      const capaExistente: CapaProduccionPuntero = {
        id: "capa-1",
        nombre: "Producción StarSeed",
        nodo: "maggabox",
        rutaRelativa: "capas_privadas/maggasukha/produccion-starseed",
        driveId: "1VdO_wGAMjJM4bGoIRIF_WovlZyYMuwqY",
        canalMetaGenesis: "Producción audiovisual · diseño",
      };

      const initialState: CapasCuentaState = { capas: [capaExistente] };
      const capaActualizada: CapaProduccionPuntero = {
        ...capaExistente,
        nombre: "Producción StarSeed actualizada",
      };

      const result = registrarCapa(initialState, capaActualizada);
      expect(result).toEqual({
        capas: [capaActualizada],
      });
    });
  });

  describe("obtenerCapaPorId", () => {
    it("devuelve la capa si existe", () => {
      const capa: CapaProduccionPuntero = {
        id: "capa-1",
        nombre: "Test",
        nodo: "maggabox",
        rutaRelativa: "ruta",
        driveId: "1abc",
        canalMetaGenesis: "canal",
      };
      const state: CapasCuentaState = { capas: [capa] };
      expect(obtenerCapaPorId(state, "capa-1")).toEqual(capa);
    });

    it("devuelve undefined si no existe", () => {
      const state: CapasCuentaState = { capas: [] };
      expect(obtenerCapaPorId(state, "no-existe")).toBeUndefined();
    });
  });

  describe("eliminarCapa", () => {
    it("elimina la capa especificada", () => {
      const capa: CapaProduccionPuntero = {
        id: "capa-1",
        nombre: "Test",
        nodo: "maggabox",
        rutaRelativa: "ruta",
        driveId: "1abc",
        canalMetaGenesis: "canal",
      };
      const initialState: CapasCuentaState = { capas: [capa] };
      expect(eliminarCapa(initialState, "capa-1")).toEqual({ capas: [] });
    });

    it("mantiene otras capas sin tocar", () => {
      const capa1: CapaProduccionPuntero = {
        id: "capa-1",
        nombre: "Test 1",
        nodo: "maggabox",
        rutaRelativa: "ruta1",
        driveId: "1abc",
        canalMetaGenesis: "canal1",
      };
      const capa2: CapaProduccionPuntero = {
        id: "capa-2",
        nombre: "Test 2",
        nodo: "maggabox",
        rutaRelativa: "ruta2",
        driveId: "1def",
        canalMetaGenesis: "canal2",
      };
      const initialState: CapasCuentaState = { capas: [capa1, capa2] };
      expect(eliminarCapa(initialState, "capa-1")).toEqual({ capas: [capa2] });
    });
  });

  describe("tieneCapa", () => {
    it("devuelve true si la capa existe", () => {
      const state: CapasCuentaState = {
        capas: [{ id: "capa-1", nombre: "Test", nodo: "m", rutaRelativa: "r", driveId: "1a", canalMetaGenesis: "c" }],
      };
      expect(tieneCapa(state, "capa-1")).toBe(true);
    });

    it("devuelve false si la capa no existe", () => {
      const state: CapasCuentaState = { capas: [] };
      expect(tieneCapa(state, "capa-1")).toBe(false);
    });
  });

  describe("filtrarCapasPorNodo", () => {
    it("filtra capas por nodo", () => {
      const capas: CapasCuentaState = {
        capas: [
          { id: "1", nombre: "A", nodo: "maggabox", rutaRelativa: "r1", driveId: "1a", canalMetaGenesis: "c1" },
          { id: "2", nombre: "B", nodo: "otro", rutaRelativa: "r2", driveId: "1b", canalMetaGenesis: "c2" },
        ],
      };
      expect(filtrarCapasPorNodo(capas, "maggabox")).toEqual({
        capas: [capas.capas[0]],
      });
    });
  });

  describe("estaSinRed", () => {
    it("devuelve true si no hay driveId válido", () => {
      const capa: CapaProduccionPuntero = {
        id: "1",
        nombre: "Test",
        nodo: "m",
        rutaRelativa: "r",
        driveId: "",
        canalMetaGenesis: "c",
      };
      expect(estaSinRed(capa)).toBe(true);
    });

    it("devuelve false si hay driveId válido", () => {
      const capa: CapaProduccionPuntero = {
        id: "1",
        nombre: "Test",
        nodo: "m",
        rutaRelativa: "r",
        driveId: "1abc123",
        canalMetaGenesis: "c",
      };
      expect(estaSinRed(capa)).toBe(false);
    });
  });

  describe("crearCapaProduccion", () => {
    it("crea una capa con el id correcto", () => {
      const capa = crearCapaProduccion({
        nombre: "Producción StarSeed",
        nodo: "maggabox",
        rutaRelativa: "capas_privadas/maggasukha/produccion-starseed",
        driveId: "1VdO_wGAMjJM4bGoIRIF_WovlZyYMuwqY",
        canalMetaGenesis: "Producción audiovisual · diseño",
      });
      expect(capa.id).toBe(CAPA_PRODUCCION_ID);
      expect(capa.nombre).toBe("Producción StarSeed");
      expect(capa.nodo).toBe("maggabox");
    });
  });
});