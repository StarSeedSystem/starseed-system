import { describe, it, expect } from "vitest";

import { type Edificio, type Piso } from "../tipos";
import {
  PLANTILLAS_META_GENESIS_EXPORT,
  PLANTILLA_GENESIS,
  PLANTILLA_POLIGENESIS,
  crearEdificioMetaGenesis,
  crearEdificioGenesis,
  crearEdificioPoliGenesis,
  obtenerPlantaMetaGenesis,
  listarPlantillasMetaGenesis,
} from "../plantillas";

describe("plantillas de edificios", () => {
  describe("PLANTILLAS_META_GENESIS_EXPORT", () => {
    it("debe tener las 6 plantillas definidas", () => {
      const nombres = Object.keys(PLANTILLAS_META_GENESIS_EXPORT);
      expect(nombres).toHaveLength(6);
      expect(nombres).toContain("direccion");
      expect(nombres).toContain("enjambre");
      expect(nombres).toContain("pruebas");
      expect(nombres).toContain("publicacion");
      expect(nombres).toContain("nodos");
      expect(nombres).toContain("biblioteca");
    });

    it("cada plantilla debe tener id, nombre, funcion y permisos", () => {
      for (const planta of Object.values(PLANTILLAS_META_GENESIS_EXPORT)) {
        expect(planta.id).toBeDefined();
        expect(planta.nombre).toBeDefined();
        expect(planta.funcion).toBeDefined();
        expect(planta.permisos).toBeDefined();
        expect(planta.vistas).toBeDefined();
      }
    });

    it("Dirección debe ser de función contenidos", () => {
      expect(PLANTILLAS_META_GENESIS_EXPORT.direccion.funcion).toBe("contenidos");
    });

    it("Enjambre debe ser de función nodos", () => {
      expect(PLANTILLAS_META_GENESIS_EXPORT.enjambre.funcion).toBe("nodos");
    });

    it("Pruebas debe ser de función recursos", () => {
      expect(PLANTILLAS_META_GENESIS_EXPORT.pruebas.funcion).toBe("recursos");
    });

    it("Publicación debe ser de función desarrollo", () => {
      expect(PLANTILLAS_META_GENESIS_EXPORT.publicacion.funcion).toBe("desarrollo");
    });

    it("Nodos debe ser de función recursos", () => {
      expect(PLANTILLAS_META_GENESIS_EXPORT.nodos.funcion).toBe("recursos");
    });

    it("Biblioteca debe ser de función comunidad", () => {
      expect(PLANTILLAS_META_GENESIS_EXPORT.biblioteca.funcion).toBe("comunidad");
    });
  });

  describe("PLANTILLA_GENESIS", () => {
    it("debe tener la estructura correcta", () => {
      expect(PLANTILLA_GENESIS.id).toBe("genesis-default");
      expect(PLANTILLA_GENESIS.nombre).toBe("Genesis");
      expect(PLANTILLA_GENESIS.ambito).toBe("genesis");
      expect(PLANTILLA_GENESIS.pisos).toHaveLength(1);
    });

    it("el piso debe ser Operaciones", () => {
      const piso = PLANTILLA_GENESIS.pisos[0];
      expect(piso.id).toBe("genesis-operaciones");
      expect(piso.nombre).toBe("Operaciones");
      expect(piso.funcion).toBe("operaciones");
    });
  });

  describe("PLANTILLA_POLIGENESIS", () => {
    it("debe tener la estructura correcta", () => {
      expect(PLANTILLA_POLIGENESIS.id).toBe("poligenesis-default");
      expect(PLANTILLA_POLIGENESIS.nombre).toBe("PoliGenesis");
      expect(PLANTILLA_POLIGENESIS.ambito).toBe("poligenesis");
      expect(PLANTILLA_POLIGENESIS.pisos).toHaveLength(3);
    });

    it("debe tener los 3 pisos: Inicio, Desarrollo, Comunidad", () => {
      const nombres = PLANTILLA_POLIGENESIS.pisos.map((p: Piso) => p.nombre);
      expect(nombres).toContain("Inicio");
      expect(nombres).toContain("Desarrollo");
      expect(nombres).toContain("Comunidad");
    });
  });

  describe("crearEdificioMetaGenesis", () => {
    it("debe crear un edificio MetaGenesis con 6 pisos", () => {
      const edificio = crearEdificioMetaGenesis("meta-1", "usuario-1");

      expect(edificio.id).toBe("meta-1");
      expect(edificio.nombre).toBe("MetaGenesis");
      expect(edificio.dueno).toBe("usuario-1");
      expect(edificio.ambito).toBe("metagenesis");
      expect(edificio.pisos).toHaveLength(6);
      expect(edificio.meta?.version).toBe(1);
    });

    it("los 6 pisos deben tener los nombres correctos", () => {
      const edificio = crearEdificioMetaGenesis("meta-1", "usuario-1");
      const nombres = edificio.pisos.map((p) => p.nombre);

      expect(nombres).toContain("Dirección");
      expect(nombres).toContain("Enjambre");
      expect(nombres).toContain("Pruebas");
      expect(nombres).toContain("Publicación");
      expect(nombres).toContain("Nodos");
      expect(nombres).toContain("Biblioteca");
    });
  });

  describe("crearEdificioGenesis", () => {
    it("debe crear un edificio Genesis con 1 piso", () => {
      const edificio = crearEdificioGenesis("gen-1", "usuario-1");

      expect(edificio.id).toBe("gen-1");
      expect(edificio.nombre).toBe("Genesis");
      expect(edificio.dueno).toBe("usuario-1");
      expect(edificio.ambito).toBe("genesis");
      expect(edificio.pisos).toHaveLength(1);
      expect(edificio.pisos[0].nombre).toBe("Operaciones");
      expect(edificio.meta?.version).toBe(1);
    });
  });

  describe("crearEdificioPoliGenesis", () => {
    it("debe crear un edificio PoliGenesis con 3 pisos", () => {
      const edificio = crearEdificioPoliGenesis("poly-1", "usuario-1");

      expect(edificio.id).toBe("poly-1");
      expect(edificio.nombre).toBe("PoliGenesis");
      expect(edificio.dueno).toBe("usuario-1");
      expect(edificio.ambito).toBe("poligenesis");
      expect(edificio.pisos).toHaveLength(3);
      expect(edificio.meta?.version).toBe(1);
    });

    it("los 3 pisos deben tener los nombres correctos", () => {
      const edificio = crearEdificioPoliGenesis("poly-1", "usuario-1");
      const nombres = edificio.pisos.map((p) => p.nombre);

      expect(nombres).toContain("Inicio");
      expect(nombres).toContain("Desarrollo");
      expect(nombres).toContain("Comunidad");
    });
  });

  describe("obtenerPlantaMetaGenesis", () => {
    it("debe obtener una plantilla por nombre", () => {
      const planta = obtenerPlantaMetaGenesis("direccion");

      expect(planta.nombre).toBe("Dirección");
      expect(planta.id).toBe("meta-direccion");
    });

    it("debo obtener todas las plantillas", () => {
      const nombres = listarPlantillasMetaGenesis();

      expect(nombres).toHaveLength(6);
      expect(nombres).toContain("direccion");
      expect(nombres).toContain("enjambre");
      expect(nombres).toContain("pruebas");
      expect(nombres).toContain("publicacion");
      expect(nombres).toContain("nodos");
      expect(nombres).toContain("biblioteca");
    });
  });
});