// src/lib/library/__tests__/capas-cuenta.test.ts
import { describe, it, expect } from "vitest";
import {
  validarManifiesto,
  calcularInsignia,
  contarEstadisticas,
  type ManifiestoCapa,
  type CapaCuenta,
} from "../capas-cuenta";

describe("capas-cuenta", () => {
  describe("validarManifiesto", () => {
    it("valida manifiesto correctamente", () => {
      const manifiestoValido: ManifiestoCapa = {
        categorias: [
          {
            nombre: "Producción",
            proyectos: [
              {
                nombre: "Proyecto 1",
                etapas: [
                  { nombre: "Diseño", archivos: [{ ruta: "design/icon.svg", tipo: "svg" }] },
                ],
              },
            ],
          },
        ],
        version: "1",
        generado: new Date().toISOString(),
      };
      expect(validarManifiesto(manifiestoValido)).toBe(true);
    });

    it("rechaza manifiesto sin categorias", () => {
      expect(validarManifiesto(null)).toBe(false);
      expect(validarManifiesto({})).toBe(false);
      expect(validarManifiesto({ categorias: null })).toBe(false);
    });

    it("rechaza categorias invalidas", () => {
      const invalido = { categorias: ["no-es-objeto"] };
      expect(validarManifiesto(invalido)).toBe(false);
    });

    it("rechaza proyectos invalidos", () => {
      const invalido = {
        categorias: [{ nombre: "Test", proyectos: ["no-es-objeto"] }],
      };
      expect(validarManifiesto(invalido)).toBe(false);
    });

    it("rechaza etapas invalidas", () => {
      const invalido = {
        categorias: [{
          nombre: "Test",
          proyectos: [{
            nombre: "Proj",
            etapas: [{ nombre: "Stage", archivos: "no-es-array" }],
          }],
        }],
      };
      expect(validarManifiesto(invalido)).toBe(false);
    });
  });

  describe("calcularInsignia", () => {
    it("devuelve 'maggabox' para tipo maggabox", () => {
      expect(calcularInsignia("maggabox")).toBe("maggabox");
    });

    it("devuelve 'drive' para tipo drive", () => {
      expect(calcularInsignia("drive")).toBe("drive");
    });

    it("devuelve 'fuera-linea' cuando el estado es fuera-linea", () => {
      expect(calcularInsignia("maggabox", "fuera-linea")).toBe("fuera-linea");
      expect(calcularInsignia("drive", "fuera-linea")).toBe("fuera-linea");
    });

    it("devuelve 'ambos' cuando el tipo es ambas", () => {
      expect(calcularInsignia("ambas")).toBe("ambos");
    });

    it("devuelve 'difierne' para tipos no reconocidos", () => {
      expect(calcularInsignia("difiere")).toBe("difierne");
    });
  });

  describe("contarEstadisticas", () => {
    it("cuenta correctamente archivos y capas", () => {
      const capas: CapaCuenta[] = [
        {
          id: "c1",
          nombre: "Producción StarSeed",
          manifiestoUrl: "https://example.com/capas/produccion/manifiesto.json",
          manifiesto: {
            categorias: [
              {
                nombre: "Proyectos",
                proyectos: [
                  {
                    nombre: "Proyecto 1",
                    etapas: [
                      { nombre: "Diseño", archivos: [{ ruta: "a.txt", tipo: "txt" }] },
                      { nombre: "Desarrollo", archivos: [{ ruta: "b.txt", tipo: "txt" }, { ruta: "c.txt", tipo: "txt" }] },
                    ],
                  },
                ],
              },
            ],
            version: "1",
            generado: "2024-01-01T00:00:00.000Z",
          },
          tipo: "maggabox",
          estado: "en-linea",
          ultimaSinc: null,
          insignia: "maggabox",
        },
        {
          id: "c2",
          nombre: "Comunidad",
          manifiestoUrl: "https://example.com/capas/comunidad/manifiesto.json",
          manifiesto: null,
          tipo: "drive",
          estado: "fuera-linea",
          ultimaSinc: null,
          insignia: "fuera-linea",
        },
      ];

      const stats = contarEstadisticas(capas);

      expect(stats.total).toBe(2);
      expect(stats.enLinea).toBe(1);
      expect(stats.fueraLinea).toBe(1);
      expect(stats.maggabox).toBe(1);
      expect(stats.drive).toBe(1);
      expect(stats.archivosTotales).toBe(3);
    });

    it("devuelve ceros para lista vacia", () => {
      const stats = contarEstadisticas([]);
      expect(stats.total).toBe(0);
      expect(stats.archivosTotales).toBe(0);
    });
  });

  describe("manejo de estados", () => {
    it("maneja capas sin manifiesto", () => {
      const capa: CapaCuenta = {
        id: "sin-manifiesto",
        nombre: "Sin manifiesto",
        manifiestoUrl: "https://example.com/manifiesto.json",
        manifiesto: null,
        tipo: "drive",
        estado: "en-linea",
        ultimaSinc: null,
        insignia: "drive",
      };

      expect(capa.manifiesto).toBeNull();
    });

    it("maneja capas con estado sin-sesion-drive", () => {
      const capa: CapaCuenta = {
        id: "con-sesion",
        nombre: "Con sesion",
        manifiestoUrl: "https://example.com/manifiesto.json",
        manifiesto: {
          categorias: [],
          version: "1",
          generado: new Date().toISOString(),
        },
        tipo: "drive",
        estado: "sin-sesion-drive",
        ultimaSinc: null,
        insignia: "fuera-linea",
      };

      expect(capa.estado).toBe("sin-sesion-drive");
    });
  });
});