import { describe, it, expect } from "vitest";
import {
  tipoVinculoEsValido,
  generarIdEdificio,
  generarIdPiso,
  generarIdVinculo,
  validarEdificio,
  validarPiso,
  validarVinculo,
  vecinosDePiso,
  pisosPorFuncion,
  pisosDeNodo,
} from "../modelo";
import type { Edificio, Piso, Vínculo, TipoVinculo } from "../tipos";

describe("modelo de edificios", () => {
  describe("generación de IDs", () => {
    it("generarIdEdificio devuelve un string no vacío", () => {
      const id = generarIdEdificio();
      expect(typeof id).toBe("string");
      expect(id.length).toBeGreaterThan(0);
    });

    it("generarIdPiso devuelve un string no vacío", () => {
      const id = generarIdPiso();
      expect(typeof id).toBe("string");
      expect(id.length).toBeGreaterThan(0);
    });

    it("generarIdVinculo devuelve un string no vacío", () => {
      const id = generarIdVinculo();
      expect(typeof id).toBe("string");
      expect(id.length).toBeGreaterThan(0);
    });
  });

  describe("validación de tipos de vínculo", () => {
    it("tipoVinculoEsValido reconoce los tipos válidos", () => {
      expect(tipoVinculoEsValido("contiene")).toBe(true);
      expect(tipoVinculoEsValido("sincroniza")).toBe(true);
      expect(tipoVinculoEsValido("alimenta")).toBe(true);
      expect(tipoVinculoEsValido("ejecuta")).toBe(true);
      expect(tipoVinculoEsValido("refleja")).toBe(true);
    });

    it("tipoVinculoEsValido rechaza tipos inválidos", () => {
      expect(tipoVinculoEsValido("invalido")).toBe(false);
      expect(tipoVinculoEsValido("")).toBe(false);
    });
  });

  describe("validarEdificio", () => {
    const edificioBase: Edificio = {
      id: "e1",
      dueño: "user1",
      nombre: "Edificio Test",
      ambito: "metagenesis",
      pisos: [],
      vínculos: [],
      piezas: [],
    };

    it("acepta un edificio válido", () => {
      expect(validarEdificio(edificioBase)).toBe(true);
    });

    it("rechaza edificio sin id", () => {
      const ed = { ...edificioBase, id: "" };
      expect(validarEdificio(ed)).toBe(false);
    });

    it("rechaza edificio sin dueño", () => {
      const ed = { ...edificioBase, dueño: "" };
      expect(validarEdificio(ed)).toBe(false);
    });

    it("rechaza edificio con ámbito inválido", () => {
      const ed = { ...edificioBase, ambito: "invalido" as unknown as Edificio["ambito"] };
      expect(validarEdificio(ed)).toBe(false);
    });
  });

  describe("validarPiso", () => {
    const pisoBase: Piso = {
      id: "p1",
      nombre: "Piso Test",
      funcion: "desarrollo",
      piezas: [],
      vistas: [{ tipo: "2D", activo: true }],
      permisos: [],
      asignacion: {
        nodos: ["n1"],
        neuronas: [],
        capaTransmision: "local",
      },
    };

    it("acepta un piso válido", () => {
      expect(validarPiso(pisoBase)).toBe(true);
    });

    it("rechaza piso sin id", () => {
      const p = { ...pisoBase, id: "" };
      expect(validarPiso(p)).toBe(false);
    });

    it("rechaza piso sin nombre", () => {
      const p = { ...pisoBase, nombre: "" };
      expect(validarPiso(p)).toBe(false);
    });

    it("rechaza piso con función inválida", () => {
      const p = { ...pisoBase, funcion: "invalido" as unknown as Piso["funcion"] };
      expect(validarPiso(p)).toBe(false);
    });
  });

  describe("validarVinculo", () => {
    const vínculoBase: Vínculo = {
      id: "v1",
      origenId: "p1",
      destinoId: "p2",
      tipo: "contiene",
    };

    it("acepta un vínculo válido", () => {
      expect(validarVinculo(vínculoBase)).toBe(true);
    });

    it("rechaza vínculo sin id", () => {
      const v = { ...vínculoBase, id: "" };
      expect(validarVinculo(v)).toBe(false);
    });

    it("rechaza vínculo con origen vacío", () => {
      const v = { ...vínculoBase, origenId: "" };
      expect(validarVinculo(v)).toBe(false);
    });

    it("rechaza vínculo con destino vacío", () => {
      const v = { ...vínculoBase, destinoId: "" };
      expect(validarVinculo(v)).toBe(false);
    });

    it("rechaza vínculo con tipo inválido", () => {
      const v = { ...vínculoBase, tipo: "invalido" as TipoVinculo };
      expect(validarVinculo(v)).toBe(false);
    });
  });

  describe("vecinosDePiso", () => {
    const edificio: Edificio = {
      id: "e1",
      dueño: "user1",
      nombre: "Test",
      ambito: "metagenesis",
      pisos: [
        { id: "p1", nombre: "Piso 1", funcion: "desarrollo", piezas: [], vistas: [{ tipo: "2D", activo: true }], permisos: [], asignacion: { nodos: [], neuronas: [], capaTransmision: "" } },
        { id: "p2", nombre: "Piso 2", funcion: "biblioteca", piezas: [], vistas: [{ tipo: "2D", activo: true }], permisos: [], asignacion: { nodos: [], neuronas: [], capaTransmision: "" } },
      ],
      vínculos: [
        { id: "v1", origenId: "p1", destinoId: "p2", tipo: "contiene" },
        { id: "v2", origenId: "p2", destinoId: "p1", tipo: "sincroniza" },
      ],
      piezas: [],
    };

    it("devuelve los vecinos de un piso", () => {
      const vecinos = vecinosDePiso(edificio, "p1");
      expect(vecinos).toContain("p2");
      expect(vecinos.length).toBe(1);
    });

    it("devuelve array vacío para piso sin vecinos", () => {
      const ed: Edificio = { ...edificio, vínculos: [] };
      const vecinos = vecinosDePiso(ed, "p1");
      expect(vecinos).toEqual([]);
    });

    it("devuelve array vacío para piso inexistente", () => {
      const vecinos = vecinosDePiso(edificio, "inexistente");
      expect(vecinos).toEqual([]);
    });
  });

  describe("pisosPorFuncion", () => {
    const edificio: Edificio = {
      id: "e1",
      dueño: "user1",
      nombre: "Test",
      ambito: "metagenesis",
      pisos: [
        { id: "p1", nombre: "Desarrollo", funcion: "desarrollo", piezas: [], vistas: [{ tipo: "2D", activo: true }], permisos: [], asignacion: { nodos: [], neuronas: [], capaTransmision: "" } },
        { id: "p2", nombre: "Biblioteca", funcion: "biblioteca", piezas: [], vistas: [{ tipo: "2D", activo: true }], permisos: [], asignacion: { nodos: [], neuronas: [], capaTransmision: "" } },
        { id: "p3", nombre: "Comunidad", funcion: "comunidad", piezas: [], vistas: [{ tipo: "2D", activo: true }], permisos: [], asignacion: { nodos: [], neuronas: [], capaTransmision: "" } },
      ],
      vínculos: [],
      piezas: [],
    };

    it("devuelve los pisos por función", () => {
      const desarrollo = pisosPorFuncion(edificio, "desarrollo");
      expect(desarrollo).toHaveLength(1);
      expect(desarrollo[0].id).toBe("p1");
    });

    it("devuelve array vacío si no hay pisos con esa función", () => {
      const libres = pisosPorFuncion(edificio, "libre");
      expect(libres).toEqual([]);
    });
  });

  describe("pisosDeNodo", () => {
    const edificio: Edificio = {
      id: "e1",
      dueño: "user1",
      nombre: "Test",
      ambito: "metagenesis",
      pisos: [
        {
          id: "p1",
          nombre: "Piso 1",
          funcion: "desarrollo",
          piezas: [],
          vistas: [{ tipo: "2D", activo: true }],
          permisos: [],
          asignacion: { nodos: ["n1", "n2"], neuronas: [], capaTransmision: "local" },
        },
        {
          id: "p2",
          nombre: "Piso 2",
          funcion: "biblioteca",
          piezas: [],
          vistas: [{ tipo: "2D", activo: true }],
          permisos: [],
          asignacion: { nodos: ["n2", "n3"], neuronas: [], capaTransmision: "mesh" },
        },
      ],
      vínculos: [],
      piezas: [],
    };

    it("devuelve los pisos asignados a un nodo", () => {
      const pisosN2 = pisosDeNodo(edificio, "n2");
      expect(pisosN2).toHaveLength(2);
      expect(pisosN2.map((p) => p.id)).toContain("p1");
      expect(pisosN2.map((p) => p.id)).toContain("p2");
    });

    it("devuelve array vacío si el nodo no está asignado", () => {
      const pisosNx = pisosDeNodo(edificio, "nx");
      expect(pisosNx).toEqual([]);
    });
  });
});