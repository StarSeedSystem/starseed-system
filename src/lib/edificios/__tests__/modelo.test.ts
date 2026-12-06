import { describe, it, expect } from "vitest";

import {
  type Edificio,
  type Piso,
  type Vinculo,
} from "../tipos";
import {
  crearEdificio,
  renombrarPiso,
  aniadirPiso,
  quitarPiso,
  aniadirVinculo,
  quitarVinculo,
  vecinosDePiso,
  pisosPorFuncion,
  pisosDeNodo,
  validarEdificio,
  migrarEdificio,
} from "../modelo";

describe("modelo de edificios (lógica pura)", () => {
  const piso1: Piso = {
    id: "piso-1",
    nombre: "Dirección",
    funcion: "contenidos",
    piezas: [],
    fuentes: [],
    permisos: { nivel: "privado" },
    asignacion: [],
    vistas: { tipo: "2d" },
  };

  const piso2: Piso = {
    id: "piso-2",
    nombre: "Enjambre",
    funcion: "nodos",
    piezas: [],
    Fuentes: [],
    permisos: { nivel: "privado" },
    asignacion: [],
    vistas: { tipo: "3d" },
  };

  const piso3: Piso = {
    id: "piso-3",
    nombre: "Pruebas",
    funcion: "recursos",
    piezas: [],
    Fuentes: [],
    permisos: { nivel: "privado" },
    asignacion: [{ nodoId: "nodo-1" }],
    vistas: { tipo: "2d" },
  };

  const vinculo1: Vinculo = {
    id: "vinculo-1",
    tipo: "contiene",
    origenId: "piso-1",
    destinoId: "piso-2",
  };

  describe("crearEdificio", () => {
    it("debe crear un edificio vacío con los campos correctos", () => {
      const edificio = crearEdificio("ed-1", "Mi Edificio", "usuario-1", "metagenesis");

      expect(edificio.id).toBe("ed-1");
      expect(edificio.nombre).toBe("Mi Edificio");
      expect(edificio.dueño).toBe("usuario-1");
      expect(edificio.ambito).toBe("metagenesis");
      expect(edificio.pisos).toEqual([]);
      expect(edificio.vínculos).toEqual([]);
      expect(edificio.meta?.version).toBe(1);
      expect(edificio.creado).toBeDefined();
      expect(edificio.actualizado).toBeDefined();
    });
  });

  describe("renombrarPiso", () => {
    it("debe renombrar un piso existente", () => {
      const edificio = crearEdificio("ed-1", "Test", "u1", "libre");
      const conPiso = aniadirPiso(edificio, piso1);

      const renombrado = renombrarPiso(conPiso, "piso-1", "Nueva Dirección");

      expect(renombrado.pisos[0].nombre).toBe("Nueva Dirección");
      expect(renombrado.actualizado).toBeDefined();
    });

    it("debe lanzar error si el piso no existe", () => {
      const edificio = crearEdificio("ed-1", "Test", "u1", "libre");

      expect(() => renombrarPiso(edificio, "no-existe", "Nuevo")).toThrow(
        "Piso con id no-existe no encontrado"
      );
    });

    it("debe lanzar error si el nuevo nombre ya existe", () => {
      const edificio = crearEdificio("ed-1", "Test", "u1", "libre");
      const conPiso1 = aniadirPiso(edificio, { ...piso1, nombre: "Dirección" });
      const conPiso2 = aniadirPiso(conPiso1, { ...piso2, nombre: "Enjambre" });

      expect(() => renombrarPiso(conPiso2, "piso-1", "Enjambre")).toThrow(
        'Ya existe un piso llamado "Enjambre"'
      );
    });
  });

  describe("aniadirPiso", () => {
    it("debe añadir un piso a un edificio vacío", () => {
      const edificio = crearEdificio("ed-1", "Test", "u1", "libre");
      const resultado = aniadirPiso(edificio, piso1);

      expect(resultado.pisos).toHaveLength(1);
      expect(resultado.pisos[0].id).toBe("piso-1");
      expect(resultado.actualizado).toBeDefined();
    });

    it("debe lanzar error si el id ya existe", () => {
      const edificio = crearEdificio("ed-1", "Test", "u1", "libre");
      const conPiso = aniadirPiso(edificio, piso1);

      expect(() => aniadirPiso(conPiso, piso1)).toThrow(
        "Ya existe un piso con id piso-1"
      );
    });

    it("debe lanzar error si el nombre ya existe", () => {
      const edificio = crearEdificio("ed-1", "Test", "u1", "libre");
      console.log("DEBUG: edificio recién creado pisos:", edificio.pisos);
      const conPiso1 = aniadirPiso(edificio, { ...piso1, id: "piso-2" });
      
      // Verify conPiso1 has a piso with nombre "Dirección"
      console.log("DEBUG: conPiso1 pisos:", conPiso1.pisos.map(p => ({ id: p.id, nombre: p.nombre })));
      
      const pisoDuplicado = { ...piso2, id: "piso-3", nombre: "Dirección" };
      
      // This should throw because conPiso1 already has a piso named "Dirección"
      try {
        aniadirPiso(conPiso1, pisoDuplicado);
        console.log("DEBUG: Function did NOT throw! Result pisos:", conPiso1.pisos.map(p => ({ id: p.id, nombre: p.nombre })));
        throw new Error("Expected function to throw but it didn't");
      } catch (e) {
        console.log("DEBUG: Function threw:", e instanceof Error ? e.message : e);
        throw e;
      }
    });
  });

  describe("quitarPiso", () => {
    it("debe quitar un piso sin vínculos", () => {
      const edificio = crearEdificio("ed-1", "Test", "u1", "libre");
      const conPiso1 = aniadirPiso(edificio, piso1);
      const conPiso2 = aniadirPiso(conPiso1, piso2);

      const { edificio: resultado, error } = quitarPiso(conPiso2, "piso-1");

      expect(error).toBeUndefined();
      expect(resultado.pisos).toHaveLength(1);
      expect(resultado.pisos[0].id).toBe("piso-2");
    });

    it("debe retornar error si el piso no existe", () => {
      const edificio = crearEdificio("ed-1", "Test", "u1", "libre");

      const { error } = quitarPiso(edificio, "no-existe");

      expect(error).toBe("Piso con id no-existe no encontrado");
    });

    it("debe retornar error si el piso tiene vínculos activos", () => {
      const edificio = crearEdificio("ed-1", "Test", "u1", "libre");
      const conPiso1 = aniadirPiso(edificio, piso1);
      const conPiso2 = aniadirPiso(conPiso1, piso2);
      const { edificio: conVinculo } = aniadirVinculo(conPiso2, vinculo1);

      const { error } = quitarPiso(conVinculo, "piso-1");

      expect(error).toContain("No se puede quitar el piso piso-1: tiene vínculos activos");
    });
  });

  describe("aniadirVinculo", () => {
    it("debe añadir un vínculo entre dos pisos existentes", () => {
      const edificio = crearEdificio("ed-1", "Test", "u1", "libre");
      const conPiso1 = aniadirPiso(edificio, piso1);
      const conPiso2 = aniadirPiso(conPiso1, piso2);

      const { edificio: resultado, error } = aniadirVinculo(conPiso2, vinculo1);

      expect(error).toBeUndefined();
      expect(resultado.vínculos).toHaveLength(1);
      expect(resultado.vínculos[0].id).toBe("vinculo-1");
    });

    it("debe retornar error si el origen no existe", () => {
      const edificio = crearEdificio("ed-1", "Test", "u1", "libre");
      const conPiso = aniadirPiso(edificio, piso1);
      const vinculoInvalido = { ...vinculo1, origenId: "no-existe" };

      const { error } = aniadirVinculo(conPiso, vinculoInvalido);

      expect(error).toContain("Origen no-existe no existe en el edificio");
    });

    it("debe retornar error si el destino no existe", () => {
      const edificio = crearEdificio("ed-1", "Test", "u1", "libre");
      const conPiso = aniadirPiso(edificio, piso1);
      const vinculoInvalido = { ...vinculo1, destinoId: "no-existe" };

      const { error } = aniadirVinculo(conPiso, vinculoInvalido);

      expect(error).toContain("Destino no-existe no existe en el edificio");
    });
  });

  describe("quitarVinculo", () => {
    it("debe quitar un vínculo existente", () => {
      const edificio = crearEdificio("ed-1", "Test", "u1", "libre");
      const conPiso1 = aniadirPiso(edificio, piso1);
      const conPiso2 = aniadirPiso(conPiso1, piso2);
      const { edificio: conVinculo } = aniadirVinculo(conPiso2, vinculo1);

      const resultado = quitarVinculo(conVinculo, "vinculo-1");

      expect(resultado.vínculos).toHaveLength(0);
    });
  });

  describe("vecinosDePiso", () => {
    it("debe encontrar vecinos conectados", () => {
      const edificio = crearEdificio("ed-1", "Test", "u1", "libre");
      const conPiso1 = aniadirPiso(edificio, piso1);
      const conPiso2 = aniadirPiso(conPiso1, piso2);
      const { edificio: conVinculo } = aniadirVinculo(conPiso2, vinculo1);

      const { vecinos } = vecinosDePiso(conVinculo, "piso-1");

      expect(vecinos).toHaveLength(1);
      expect(vecinos[0].id).toBe("piso-2");
    });

    it("devolver lista vacía si no hay vecinos", () => {
      const edificio = crearEdificio("ed-1", "Test", "u1", "libre");
      const conPiso = aniadirPiso(edificio, piso1);

      const { vecinos } = vecinosDePiso(conPiso, "piso-1");

      expect(vecinos).toHaveLength(0);
    });
  });

  describe("pisosPorFuncion", () => {
    it("debe filtrar pisos por función", () => {
      const edificio = crearEdificio("ed-1", "Test", "u1", "libre");
      const conPiso1 = aniadirPiso(edificio, piso1);
      const conPiso2 = aniadirPiso(conPiso1, piso2);
      const conPiso3 = aniadirPiso(conPiso2, piso3);

      const recursos = pisosPorFuncion(conPiso3, "recursos");

      expect(recursos).toHaveLength(1);
      expect(recursos[0].id).toBe("piso-3");
    });

    it("devolver lista vacía si no hay pisos con esa función", () => {
      const edificio = crearEdificio("ed-1", "Test", "u1", "libre");
      const conPiso = aniadirPiso(edificio, piso1);

      const nodos = pisosPorFuncion(conPiso, "nodos");

      expect(nodos).toHaveLength(0);
    });
  });

  describe("pisosDeNodo", () => {
    it("debe encontrar pisos asignados a un nodo", () => {
      const edificio = crearEdificio("ed-1", "Test", "u1", "libre");
      const conPiso1 = aniadirPiso(edificio, piso1);
      const conPiso2 = aniadirPiso(conPiso1, piso2);
      const conPiso3 = aniadirPiso(conPiso2, piso3);

      const pisos = pisosDeNodo(conPiso3, "nodo-1");

      expect(pisos).toHaveLength(1);
      expect(pisos[0].id).toBe("piso-3");
    });

    it("devolver lista vacía si ningún piso está asignado al nodo", () => {
      const edificio = crearEdificio("ed-1", "Test", "u1", "libre");
      const conPiso = aniadirPiso(edificio, piso1);

      const pisos = pisosDeNodo(conPiso, "nodo-1");

      expect(pisos).toHaveLength(0);
    });
  });

  describe("validarEdificio", () => {
    it("debe validar un edificio correcto", () => {
      const edificio = crearEdificio("ed-1", "Test", "u1", "libre");
      const conPiso1 = aniadirPiso(edificio, piso1);
      const conPiso2 = aniadirPiso(conPiso1, piso2);
      const { edificio: conVinculo } = aniadirVinculo(conPiso2, vinculo1);

      const { valido, errores } = validarEdificio(conVinculo);

      expect(valido).toBe(true);
      expect(errores).toHaveLength(0);
    });

    it("debe detectar ids de piso duplicados", () => {
      const edificio: Edificio = {
        ...crearEdificio("ed-1", "Test", "u1", "libre"),
        pisos: [piso1, { ...piso1, id: "piso-1" }],
      };

      const { valido, errores } = validarEdificio(edificio);

      expect(valido).toBe(false);
      expect(errores.some((e) => e.includes("Ids de piso duplicados"))).toBe(true);
    });

    it("debe detectar ids de vínculo duplicados", () => {
      const edificio: Edificio = {
        ...crearEdificio("ed-1", "Test", "u1", "libre"),
        pisos: [piso1, piso2],
        vínculos: [vinculo1, { ...vinculo1, id: "vinculo-1" }],
      };

      const { valido, errores } = validarEdificio(edificio);

      expect(valido).toBe(false);
      expect(errores.some((e) => e.includes("Ids de vínculo duplicados"))).toBe(true);
    });

    it("debe detectar vínculos con origen huérfano", () => {
      const edificio: Edificio = {
        ...crearEdificio("ed-1", "Test", "u1", "libre"),
        pisos: [piso1],
        vínculos: [{ ...vinculo1, origenId: "piso-inexistente" }],
      };

      const { valido, errores } = validarEdificio(edificio);

      expect(valido).toBe(false);
      expect(errores.some((e) => e.includes("origen piso-inexistente no existe"))).toBe(true);
    });

    it("debe detectar vínculos con destino huérfano", () => {
      const edificio: Edificio = {
        ...crearEdificio("ed-1", "Test", "u1", "libre"),
        pisos: [piso1],
        vínculos: [{ ...vinculo1, destinoId: "piso-inexistente" }],
      };

      const { valido, errores } = validarEdificio(edificio);

      expect(valido).toBe(false);
      expect(errores.some((e) => e.includes("destino piso-inexistente no existe"))).toBe(true);
    });
  });

  describe("migrarEdificio", () => {
    it("no debe cambiar un edificio ya en versión actual", () => {
      const edificio = crearEdificio("ed-1", "Test", "u1", "libre");
      const conPiso = aniadirPiso(edificio, piso1);

      const migrado = migrarEdificio(conPiso, 1);

      expect(migrado).toEqual(conPiso);
    });
  });
});