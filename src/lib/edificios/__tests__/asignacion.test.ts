/**
 * Tests para la lógica de asignación de pisos (EDI1214B).
 * Módulo PURO: sin `node:*`, sin red, sin React.
 */

import { describe, it, expect } from "vitest";
import {
  asignar,
  resumirAsignacion,
  pisosSinAsignar,
  CAPAS,
} from "../asignacion";
import type { Piso, Edificio } from "../tipos";

describe("Edificios - Asignación", () => {
  const pisoVacio: Piso = {
    id: "p1",
    edificioId: "e1",
    nombre: "Piso Test",
    funcion: "operaciones",
    descripcion: "",
    carpetas: [],
    archivos: [],
    piezas: [],
    permisos: { ver: "privado", editar: "privado", ejecutar: "privado" },
    asignacion: { nodosIds: [], neuronasIds: [], capaTransmision: "organos" },
    vista: "3d",
    creadoEn: 0,
    actualizadoEn: 0,
  };

  const edificioConPiso: Edificio = {
    id: "e1",
    nombre: "Test",
    descripcion: "",
    dueno: "alex",
    ambito: "genesis",
    pisos: [pisoVacio],
    vinculos: [],
    creadoEn: 0,
    actualizadoEn: 0,
  };

  describe("CAPAS", () => {
    it("define las 6 capas con nombre y explicación", () => {
      expect(CAPAS).toHaveLength(6);
      const ids = CAPAS.map((c) => c.id);
      expect(ids).toContain("organos");
      expect(ids).toContain("neuronas");
      expect(ids).toContain("nodos");
      expect(ids).toContain("agentes");
      expect(ids).toContain("procesos");
      expect(ids).toContain("senales");
    });
  });

  describe("asignar", () => {
    it("acepta nodos válidos", () => {
      const cambio = { nodosIds: ["nodo-1", "nodo-2"] };
      const disponibles = { nodosIds: ["nodo-1", "nodo-2", "nodo-3"], neuronasIds: [] };
      const resultado = asignar(pisoVacio, cambio, disponibles);
      expect(resultado.ok).toBe(true);
      expect(resultado.parche.asignacion.nodosIds).toEqual(["nodo-1", "nodo-2"]);
    });

    it("rechaza nodo inexistente", () => {
      const cambio = { nodosIds: ["nodo-inexistente"] };
      const disponibles = { nodosIds: ["nodo-1", "nodo-2"], neuronasIds: [] };
      const resultado = asignar(pisoVacio, cambio, disponibles);
      expect(resultado.ok).toBe(false);
      expect(resultado.motivo).toBe("El nodo nodo-inexistente no existe.");
    });

    it("quita duplicados y espacios", () => {
      const cambio = { nodosIds: ["nodo-1", " ", "nodo-1", "nodo-2 "] };
      const disponibles = { nodosIds: ["nodo-1", "nodo-2"], neuronasIds: [] };
      const resultado = asignar(pisoVacio, cambio, disponibles);
      expect(resultado.ok).toBe(true);
      expect(resultado.parche.asignacion.nodosIds).toEqual(["nodo-1", "nodo-2"]);
    });

    it("máximo 50 ids por lista", () => {
      const muchosNodos = Array.from({ length: 51 }, (_, i) => `nodo-${i}`);
      const cambio = { nodosIds: muchosNodos };
      const disponibles = { nodosIds: muchosNodos, neuronasIds: [] };
      const resultado = asignar(pisoVacio, cambio, disponibles);
      expect(resultado.ok).toBe(false);
      expect(resultado.motivo).toBe("Máximo 50 nodos por asignación.");
    });

    it("rechaza capa desconocida", () => {
      const cambio = { capaTransmision: "capa-inexistente" as any };
      const disponibles = { nodosIds: [], neuronasIds: [] };
      const resultado = asignar(pisoVacio, cambio, disponibles);
      expect(resultado.ok).toBe(false);
      expect(resultado.motivo).toBe("Capa de transmisión desconocida.");
    });

    it("acepta capa null", () => {
      const cambio = { capaTransmision: null };
      const disponibles = { nodosIds: [], neuronasIds: [] };
      const resultado = asignar(pisoVacio, cambio, disponibles);
      expect(resultado.ok).toBe(true);
    });

    it("acepta neuronas válidas", () => {
      const cambio = { neuronasIds: ["neurona-1", "neurona-2"] };
      const disponibles = { nodosIds: [], neuronasIds: ["neurona-1", "neurona-2"] };
      const resultado = asignar(pisoVacio, cambio, disponibles);
      expect(resultado.ok).toBe(true);
      expect(resultado.parche.asignacion.neuronasIds).toEqual(["neurona-1", "neurona-2"]);
    });

    it("rechaza neurona inexistente", () => {
      const cambio = { neuronasIds: ["neurona-inexistente"] };
      const disponibles = { nodosIds: [], neuronasIds: ["neurona-1"] };
      const resultado = asignar(pisoVacio, cambio, disponibles);
      expect(resultado.ok).toBe(false);
      expect(resultado.motivo).toBe("La neurona neurona-inexistente no existe.");
    });

    it("devuelve parche listo para actualizarPiso sin mutar el piso original", () => {
      const pisoOriginal = { ...pisoVacio };
      const cambio = { nodosIds: ["nodo-1"] };
      const disponibles = { nodosIds: ["nodo-1"], neuronasIds: [] };
      const resultado = asignar(pisoOriginal, cambio, disponibles);
      expect(resultado.ok).toBe(true);
      expect(pisoOriginal.asignacion.nodosIds).toEqual([]);
      expect(pisoOriginal.asignacion.capaTransmision).toBe("organos");
      expect(resultado.parche.asignacion.nodosIds).toEqual(["nodo-1"]);
    });

    it("usa la capa existente si no se especifica cambio", () => {
      const cambio = {};
      const disponibles = { nodosIds: [], neuronasIds: [] };
      const resultado = asignar(pisoVacio, cambio, disponibles);
      expect(resultado.ok).toBe(true);
      expect(resultado.parche.asignacion.capaTransmision).toBe("organos");
    });
  });

  describe("resumirAsignacion", () => {
    it("devuelve 'Sin asignar' cuando no hay nodos ni neuronas", () => {
      expect(resumirAsignacion(pisoVacio)).toBe("Sin asignar");
    });

    it("muestra 1 nodo y 1 neurona con capa", () => {
      const pisoCon1: Piso = {
        ...pisoVacio,
        asignacion: { nodosIds: ["nodo-1"], neuronasIds: ["neurona-1"], capaTransmision: "nodos" },
      };
      expect(resumirAsignacion(pisoCon1)).toBe("1 nodo, 1 neurona · capa nodos");
    });

    it("muestra varios nodos y varias neuronas", () => {
      const pisoConVarios: Piso = {
        ...pisoVacio,
        asignacion: { nodosIds: ["nodo-1", "nodo-2"], neuronasIds: ["neurona-1", "neurona-2", "neurona-3"], capaTransmision: "agentes" },
      };
      expect(resumirAsignacion(pisoConVarios)).toBe("2 nodos, 3 neuronas · capa agentes");
    });

    it("singular/para plano correcto con 0 nodos", () => {
      const piso0: Piso = {
        ...pisoVacio,
        asignacion: { nodosIds: [], neuronasIds: [], capaTransmision: "organos" },
      };
      expect(resumirAsignacion(piso0)).toBe("Sin asignar");
    });
  });

  describe("pisosSinAsignar", () => {
    it("retorna ids de pisos sin asignar", () => {
      const edificio: Edificio = {
        ...edificioConPiso,
        pisos: [
          { ...pisoVacio, id: "p1", asignacion: { nodosIds: [], neuronasIds: [], capaTransmision: "organos" } },
          {
            id: "p2",
            edificioId: "e1",
            nombre: "Con asignar",
            funcion: "operaciones",
            descripcion: "",
            carpetas: [],
            archivos: [],
            piezas: [],
            permisos: { ver: "privado", editar: "privado", ejecutar: "privado" },
            asignacion: { nodosIds: ["nodo-1"], neuronasIds: [], capaTransmision: "nodos" },
            vista: "3d",
            creadoEn: 0,
            actualizadoEn: 0,
          },
        ],
        vinculos: [],
        creadoEn: 0,
        actualizadoEn: 0,
      };
      expect(pisosSinAsignar(edificio)).toEqual(["p1"]);
    });

    it("no incluye pisos con nodos o capa distinta a organos", () => {
      const edificio: Edificio = {
        id: "e1",
        nombre: "Test",
        descripcion: "",
        dueno: "alex",
        ambito: "genesis",
        pisos: [
          {
            id: "p1",
            edificioId: "e1",
            nombre: "Piso 1",
            funcion: "operaciones",
            descripcion: "",
            carpetas: [],
            archivos: [],
            piezas: [],
            permisos: { ver: "privado", editar: "privado", ejecutar: "privado" },
            asignacion: { nodosIds: [], neuronasIds: [], capaTransmision: "nodos" },
            vista: "3d",
            creadoEn: 0,
            actualizadoEn: 0,
          },
        ],
        vinculos: [],
        creadoEn: 0,
        actualizadoEn: 0,
      };
      expect(pisosSinAsignar(edificio)).toEqual([]);
    });
  });
});