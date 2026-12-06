import { describe, it, expect } from "vitest";
import {
  PLANTILLAS_PISO,
  PLANTILLAS_EDIFICIOS,
  EDIFICIOS_POR_DEFECTO,
  plantillaEdificioPorTipo,
  obtenerPlantillaPiso,
  buscarEdificioPredeterminado,
} from "../plantillas";
import { tipoVinculoEsValido } from "../modelo";

describe("plantillas de edificios", () => {
  describe("PLANTILLAS_PISO", () => {
    it("contiene las plantillas de piso por defecto", () => {
      expect(PLANTILLAS_PISO.length).toBeGreaterThan(0);
    });

    it("tiene plantilla de desarrollo", () => {
      const desarrollo = PLANTILLAS_PISO.find((p) => p.id === "desarrollo");
      expect(desarrollo).toBeDefined();
      expect(desarrollo?.funcion).toBe("desarrollo");
    });

    it("tiene plantilla de comunidad", () => {
      const comunidad = PLANTILLAS_PISO.find((p) => p.id === "comunidad");
      expect(comunidad).toBeDefined();
      expect(comunidad?.funcion).toBe("comunidad");
    });

    it("tiene plantilla de recursos", () => {
      const recursos = PLANTILLAS_PISO.find((p) => p.id === "recursos");
      expect(recursos).toBeDefined();
      expect(recursos?.funcion).toBe("recursos");
    });

    it("tiene plantilla de operaciones", () => {
      const operaciones = PLANTILLAS_PISO.find((p) => p.id === "operaciones");
      expect(operaciones).toBeDefined();
      expect(operaciones?.funcion).toBe("operaciones");
    });

    it("tiene plantilla de biblioteca", () => {
      const biblioteca = PLANTILLAS_PISO.find((p) => p.id === "biblioteca");
      expect(biblioteca).toBeDefined();
      expect(biblioteca?.funcion).toBe("biblioteca");
    });

    it("tiene plantilla libre", () => {
      const libre = PLANTILLAS_PISO.find((p) => p.id === "libre");
      expect(libre).toBeDefined();
      expect(libre?.funcion).toBe("libre");
    });

    it("cada plantilla tiene vistas por defecto", () => {
      for (const p of PLANTILLAS_PISO) {
        expect(p.vistasPorDefecto.length).toBeGreaterThan(0);
      }
    });
  });

  describe("PLANTILLAS_EDIFICIOS", () => {
    it("contiene las plantillas de edificios", () => {
      expect(PLANTILLAS_EDIFICIOS.length).toBe(3);
    });

    it("tiene plantilla de MetaGenesis", () => {
      const mg = PLANTILLAS_EDIFICIOS.find((e) => e.tipo === "metagenesis");
      expect(mg).toBeDefined();
      expect(mg?.nombre).toBe("MetaGenesis");
      expect(mg?.ambito).toBe("metagenesis");
    });

    it("tiene plantilla de Genesis", () => {
      const g = PLANTILLAS_EDIFICIOS.find((e) => e.tipo === "genesis");
      expect(g).toBeDefined();
      expect(g?.nombre).toBe("Genesis");
      expect(g?.ambito).toBe("genesis");
    });

    it("tiene plantilla de PoliGenesis", () => {
      const pg = PLANTILLAS_EDIFICIOS.find((e) => e.tipo === "poligenesis");
      expect(pg).toBeDefined();
      expect(pg?.nombre).toBe("PoliGenesis");
      expect(pg?.ambito).toBe("poligenesis");
    });
  });

  describe("plantillaEdificioPorTipo", () => {
    it("devuelve la plantilla correcta para metagenesis", () => {
      const pg = plantillaEdificioPorTipo("metagenesis");
      expect(pg.nombre).toBe("MetaGenesis");
    });

    it("devuelve la plantilla correcta para genesis", () => {
      const g = plantillaEdificioPorTipo("genesis");
      expect(g.nombre).toBe("Genesis");
    });

    it("devuelve la plantilla correcta para poligenesis", () => {
      const pg = plantillaEdificioPorTipo("poligenesis");
      expect(pg.nombre).toBe("PoliGenesis");
    });
  });

  describe("obtenerPlantillaPiso", () => {
    it("devuelve la plantilla correcta por funci\u00f3n", () => {
      const dev = obtenerPlantillaPiso("desarrollo");
      expect(dev).toBeDefined();
      expect(dev?.id).toBe("desarrollo");
    });

    it("devuelve undefined para funci\u00f3n inv\u00e1lida", () => {
      const x = obtenerPlantillaPiso("invalido");
      expect(x).toBeUndefined();
    });
  });

  describe("EDIFICIOS_POR_DEFECTO", () => {
    it("tiene tres edificios por defecto", () => {
      expect(EDIFICIOS_POR_DEFECTO.length).toBe(3);
    });

    it("MetaGenesis tiene 6 pisos", () => {
      const mg = buscarEdificioPredeterminado("metagenesis");
      expect(mg).toBeDefined();
      expect(mg?.pisosIds.length).toBe(6);
    });

    it("Genesis tiene 3 pisos", () => {
      const g = buscarEdificioPredeterminado("genesis");
      expect(g).toBeDefined();
      expect(g?.pisosIds.length).toBe(3);
    });

    it("PoliGenesis tiene 3 pisos", () => {
      const pg = buscarEdificioPredeterminado("poligenesis");
      expect(pg).toBeDefined();
      expect(pg?.pisosIds.length).toBe(3);
    });
  });

  describe("buscarEdificioPredeterminado", () => {
    it("encuentra MetaGenesis", () => {
      const mg = buscarEdificioPredeterminado("metagenesis");
      expect(mg?.nombre).toBe("MetaGenesis");
    });

    it("encuentra Genesis", () => {
      const g = buscarEdificioPredeterminado("genesis");
      expect(g?.nombre).toBe("Genesis");
    });

    it("encuentra PoliGenesis", () => {
      const pg = buscarEdificioPredeterminado("poligenesis");
      expect(pg?.nombre).toBe("PoliGenesis");
    });

    it("devuelve undefined para id no encontrado", () => {
      const x = buscarEdificioPredeterminado("inexistente");
      expect(x).toBeUndefined();
    });
  });

  describe("estructura de MetaGenesis", () => {
    it("los pisos de MetaGenesis tienen los IDs correctos", () => {
      const mg = buscarEdificioPredeterminado("metagenesis");
      const idsEsperados = [
        "metagenesis-direccion",
        "metagenesis-enjambre",
        "metagenesis-pruebas",
        "metagenesis-publicacion",
        "metagenesis-nodos",
        "metagenesis-biblioteca",
      ];
      expect(mg?.pisosIds).toEqual(idsEsperados);
    });

    it("la plantilla de direcci\u00f3n tiene los nodos correctos", () => {
      const dir = PLANTILLAS_EDIFICIOS.find((e) => e.tipo === "metagenesis")?.pisos.find((p) => p.id === "metagenesis-direccion");
      expect(dir?.contenidoPredefinido?.nodos).toContain("mac");
      expect(dir?.contenidoPredefinido?.nodos).toContain("a1");
      expect(dir?.contenidoPredefinido?.nodos).toContain("maggabox");
      expect(dir?.contenidoPredefinido?.nodos).toContain("cloudroom");
      expect(dir?.contenidoPredefinido?.nodos).toContain("nube");
    });

    it("la plantilla de enjambre tiene operaciones de cola", () => {
      const enjambre = PLANTILLAS_EDIFICIOS.find((e) => e.tipo === "metagenesis")?.pisos.find((p) => p.id === "metagenesis-enjambre");
      expect(enjambre?.contenidoPredefinido?.operaciones).toContain("cola-verificacion");
      expect(enjambre?.contenidoPredefinido?.operaciones).toContain("cola-integracion");
    });

    it("la plantilla de pruebas tiene las operaciones correctas", () => {
      const pruebas = PLANTILLAS_EDIFICIOS.find((e) => e.tipo === "metagenesis")?.pisos.find((p) => p.id === "metagenesis-pruebas");
      expect(pruebas?.contenidoPredefinido?.operaciones).toContain("tsc");
      expect(pruebas?.contenidoPredefinido?.operaciones).toContain("vitest");
      expect(pruebas?.contenidoPredefinido?.operaciones).toContain("lint");
    });

    it("la plantilla de publicaci\u00f3n tiene recursos", () => {
      const pub = PLANTILLAS_EDIFICIOS.find((e) => e.tipo === "metagenesis")?.pisos.find((p) => p.id === "metagenesis-publicacion");
      expect(pub?.contenidoPredefinido?.recursos).toContain("puertas");
    });

    it("la plantilla de nodos tiene los nodos de infraestructura", () => {
      const nodos = PLANTILLAS_EDIFICIOS.find((e) => e.tipo === "metagenesis")?.pisos.find((p) => p.id === "metagenesis-nodos");
      expect(nodos?.contenidoPredefinido?.nodos).toContain("mac");
      expect(nodos?.contenidoPredefinido?.nodos).toContain("a1");
      expect(nodos?.contenidoPredefinido?.nodos).toContain("maggabox");
    });
  });
});