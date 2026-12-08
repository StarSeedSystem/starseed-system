// src/lib/library/__tests__/capas-cuenta.test.ts
import { describe, it, expect } from "vitest";
import {
  validarManifiesto,
  validarManifiestoSinCategorias,
  obtenerManifiestoEstandar,
  type ManifiestoCapa,
  type ArchivoManifiesto,
  type EtapaManifiesto,
  type ProyectoManifiesto,
} from "../capas-cuenta";

describe("capas-cuenta", () => {
  describe("validarManifiesto", () => {
    it("valida manifiesto correctamente", () => {
      expect(validarManifiesto({ categorias: [] })).toBe(false);
      expect(validarManifiesto({})).toBe(false);
      expect(validarManifiesto(null)).toBe(false);
    });

    it("valida manifiesto con estructura completa", () => {
      const manifiesto: ManifiestoCapa = {
        version: 1,
        generado: "2026-12-01T00:00:00.000Z",
        categorias: {
          "proyecto-1": {
            id: "proyecto-1",
            nombre: "Proyecto Uno",
            etapas: {
              "etapa-1": {
                id: "etapa-1",
                nombre: "Primera etapa",
                archivos: [
                  { id: "f1", nombre: "Archivo 1", ruta: "/proyecto-1/archivo-1.md" },
                ],
              },
            },
          },
        },
      };
      expect(validarManifiesto(manifiesto)).toBe(true);
    });

    it("rechaza manifiesto sin version numerica", () => {
      expect(validarManifiesto({ version: "1", generado: "2026-12-01", categorias: {} })).toBe(false);
    });

    it("rechaza manifiesto sin generado", () => {
      expect(validarManifiesto({ version: 1, categorias: {} })).toBe(false);
    });

    it("rechaza manifiesto sin categorias", () => {
      expect(validarManifiesto({ version: 1, generado: "2026-12-01T00:00:00.000Z" })).toBe(false);
    });

    it("rechaza categoria sin id o nombre", () => {
      const m = {
        version: 1,
        generado: "2026-12-01T00:00:00.000Z",
        categorias: {
          "p1": { nombre: "Proyecto", etapas: {} },
        },
      };
      expect(validarManifiesto(m)).toBe(false);
    });

    it("rechaza etapa sin id, nombre o archivos", () => {
      const m = {
        version: 1,
        generado: "2026-12-01T00:00:00.000Z",
        categorias: {
          "p1": {
            id: "p1",
            nombre: "Proyecto",
            etapas: {
              "e1": { nombre: "Etapa", archivos: [] },
            },
          },
        },
      };
      expect(validarManifiesto(m)).toBe(false);
    });

    it("rechaza archivo sin id, nombre o ruta", () => {
      const m = {
        version: 1,
        generado: "2026-12-01T00:00:00.000Z",
        categorias: {
          "p1": {
            id: "p1",
            nombre: "Proyecto",
            etapas: {
              "e1": {
                id: "e1",
                nombre: "Etapa",
                archivos: [{ nombre: "f1", ruta: "/ruta" }],
              },
            },
          },
        },
      };
      expect(validarManifiesto(m)).toBe(false);
    });
  });

  describe("validarManifiestoSinCategorias", () => {
    it("devuelve true para objetos sin categorias", () => {
      expect(validarManifiestoSinCategorias({})).toBe(true);
      expect(validarManifiestoSinCategorias({ foo: "bar" })).toBe(true);
    });

    it("devuelve false para objetos con categorias", () => {
      expect(validarManifiestoSinCategorias({ categorias: {} })).toBe(false);
    });

    it("devuelve false para null o no objetos", () => {
      expect(validarManifiestoSinCategorias(null)).toBe(false);
      expect(validarManifiestoSinCategorias(undefined)).toBe(false);
      expect(validarManifiestoSinCategorias("string")).toBe(false);
    });
  });

  describe("obtenerManifiestoEstandar", () => {
    it("devuelve el manifiesto estandarizado si es valido", () => {
      const m: ManifiestoCapa = {
        version: 1,
        generado: "2026-12-01T00:00:00.000Z",
        categorias: {},
      };
      const resultado = obtenerManifiestoEstandar(m);
      expect(resultado).toEqual(m);
    });

    it("devuelve null para manifiesto invalido", () => {
      expect(obtenerManifiestoEstandar(null)).toBeNull();
      expect(obtenerManifiestoEstandar({})).toBeNull();
      expect(obtenerManifiestoEstandar({ version: "1" })).toBeNull();
    });
  });

  describe("insignias medio", () => {
    it("identifica correctamente los tipos de medio", () => {
      const archivoMaggabox: ArchivoManifiesto = { id: "f1", nombre: "Archivo", ruta: "/r", medio: "maggabox" };
      const archivoDrive: ArchivoManifiesto = { id: "f2", nombre: "Archivo", ruta: "/r", medio: "drive" };
      const archivoAmbos: ArchivoManifiesto = { id: "f3", nombre: "Archivo", ruta: "/r", medio: "ambas" };
      const archivoDifiere: ArchivoManifiesto = { id: "f4", nombre: "Archivo", ruta: "/r", medio: "difiere" };
      const archivoSinMedio: ArchivoManifiesto = { id: "f5", nombre: "Archivo", ruta: "/r" };

      expect(archivoMaggabox.medio).toBe("maggabox");
      expect(archivoDrive.medio).toBe("drive");
      expect(archivoAmbos.medio).toBe("ambas");
      expect(archivoDifiere.medio).toBe("difiere");
      expect(archivoSinMedio.medio).toBeUndefined();
    });
  });

  describe("manifiesto con multiples etapas y archivos", () => {
    it("valida manifiesto con multiples proyectos", () => {
      const manifiesto: ManifiestoCapa = {
        version: 1,
        generado: "2026-12-01T00:00:00.000Z",
        categorias: {
          "proyecto-a": {
            id: "proyecto-a",
            nombre: "Proyecto A",
            etapas: {
              "eta-1": {
                id: "eta-1",
                nombre: "Diseño",
                archivos: [
                  { id: "f1", nombre: "Wireframes", ruta: "/a/wireframes.md" },
                  { id: "f2", nombre: "Mockups", ruta: "/a/mockups.fig" },
                ],
              },
              "eta-2": {
                id: "eta-2",
                nombre: "Desarrollo",
                archivos: [
                  { id: "f3", nombre: "Código", ruta: "/a/src/index.ts" },
                ],
              },
            },
          },
          "proyecto-b": {
            id: "proyecto-b",
            nombre: "Proyecto B",
            etapas: {
              "eta-1": {
                id: "eta-1",
                nombre: "Investigación",
                archivos: [],
              },
            },
          },
        },
      };
      expect(validarManifiesto(manifiesto)).toBe(true);
    });
  });

  describe("fusion de manifiestos", () => {
    it("valida manifiesto con archivos sin medio especificado", () => {
      const m = {
        version: 1,
        generado: "2026-12-01T00:00:00.000Z",
        categorias: {
          "p1": {
            id: "p1",
            nombre: "Proyecto",
            etapas: {
              "e1": {
                id: "e1",
                nombre: "Etapa",
                archivos: [{ id: "f1", nombre: "Archivo", ruta: "/r" }],
              },
            },
          },
        },
      };
      expect(validarManifiesto(m)).toBe(true);
    });

    it("acepta archivos con medio undefined o null", () => {
      const m1 = {
        version: 1,
        generado: "2026-12-01T00:00:00.000Z",
        categorias: {
          "p1": {
            id: "p1",
            nombre: "Proyecto",
            etapas: {
              "e1": {
                id: "e1",
                nombre: "Etapa",
                archivos: [
                  { id: "f1", nombre: "Archivo 1", ruta: "/r1", medio: undefined },
                  { id: "f2", nombre: "Archivo 2", ruta: "/r2", medio: null as any },
                ],
              },
            },
          },
        },
      };
      expect(validarManifiesto(m1)).toBe(true);
    });
  });

  describe("estados sin nodo y sin Drive", () => {
    it("validaManifiestoSinCategorias detecta ausencia de nodo", () => {
      const sinNodo = { version: 1, generado: "2026-12-01T00:00:00.000Z" };
      expect(validarManifiestoSinCategorias(sinNodo)).toBe(true);
    });

    it("manifiesto vacio tiene estructura valida pero sin datos", () => {
      const vacio = {
        version: 1,
        generado: "2026-12-01T00:00:00.000Z",
        categorias: {},
      };
      expect(validarManifiesto(vacio)).toBe(true);
    });
  });
});