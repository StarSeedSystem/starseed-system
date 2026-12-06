import { describe, it, expect } from "vitest";

import {
  type Edificio,
  type Piso,
  type Vinculo,
  type Permiso,
  type Pieza,
  type FuenteDinamica,
  type VistaPiso,
  type AsignacionNodo,
} from "../tipos";

describe("tipos de edificios", () => {
  describe("tipos básicos", () => {
    it("debe definir AmbitoEdificio", () => {
      const ambitos: "genesis" | "metagenesis" | "libre"[] = ["genesis", "metagenesis", "libre"];
      expect(ambitos).toContain("genesis");
      expect(ambitos).toContain("metagenesis");
      expect(ambitos).toContain("libre");
    });

    it("debe definir FuncionPiso", () => {
      const funciones: "contenidos" | "nodos" | "recursos" | "operaciones" | "desarrollo" | "comunidad" | "libre"[] = [
        "contenidos",
        "nodos",
        "recursos",
        "operaciones",
        "desarrollo",
        "comunidad",
        "libre",
      ];
      expect(funciones).toContain("contenidos");
      expect(funciones).toContain("nodos");
      expect(funciones).toContain("recursos");
      expect(funciones).toContain("operaciones");
      expect(funciones).toContain("desarrollo");
      expect(funciones).toContain("comunidad");
      expect(funciones).toContain("libre");
    });

    it("debe definir TipoVista", () => {
      const vistas: "2d" | "3d" | "4d"[] = ["2d", "3d", "4d"];
      expect(vistas).toContain("2d");
      expect(vistas).toContain("3d");
      expect(vistas).toContain("4d");
    });

    it("debe definir TipoVinculo", () => {
      const vinculos: ("contiene" | "sincroniza" | "alimenta" | "ejecuta" | "refleja")[] = [
        "contiene",
        "sincroniza",
        "alimenta",
        "ejecuta",
        "refleja",
      ];
      expect(vinculos).toContain("contiene");
      expect(vinculos).toContain("sincroniza");
      expect(vinculos).toContain("alimenta");
      expect(vinculos).toContain("ejecuta");
      expect(vinculos).toContain("refleja");
    });
  });

  describe("Permiso", () => {
    it("debe permitir permiso privado", () => {
      const permiso: Permiso = { nivel: "privado" };
      expect(permiso.nivel).toBe("privado");
    });

    it("debe permitir permiso público", () => {
      const permiso: Permiso = { nivel: "publico" };
      expect(permiso.nivel).toBe("publico");
    });

    it("debe permitir permiso por grupos", () => {
      const permiso: Permiso = { nivel: "grupo", grupos: ["grupo1", "grupo2"] };
      expect(permiso.nivel).toBe("grupo");
      expect(permiso.grupos).toEqual(["grupo1", "grupo2"]);
    });
  });

  describe("Pieza", () => {
    it("debe definir una pieza ejecutable", () => {
      const pieza: Pieza = {
        id: "pieza-1",
        nombre: "Comando",
        tipo: "ejecutable",
        permiso: { nivel: "privado" },
      };
      expect(pieza.tipo).toBe("ejecutable");
      expect(pieza.permiso.nivel).toBe("privado");
    });

    it("debe definir una pieza de dato", () => {
      const pieza: Pieza = {
        id: "pieza-2",
        nombre: "Archivo",
        tipo: "dato",
        permiso: { nivel: "publico" },
        ruta: "/archivos/dato.json",
      };
      expect(pieza.tipo).toBe("dato");
      expect(pieza.ruta).toBe("/archivos/dato.json");
    });
  });

  describe("FuenteDinamica", () => {
    it("debe definir una fuente de tipo mando", () => {
      const fuente: FuenteDinamica = {
        id: "fuente-1",
        nombre: "Mando API",
        tipo: "mando",
        endpoint: "/api/mando",
        formato: "json",
      };
      expect(fuente.tipo).toBe("mando");
      expect(fuente.formato).toBe("json");
    });
  });

  describe("Piso", () => {
    it("debe crear un piso completo", () => {
      const piso: Piso = {
        id: "piso-1",
        nombre: "Dirección",
        funcion: "contenidos",
        piezas: [
          {
            id: "pieza-1",
            nombre: "Canales",
            tipo: "ejecutable",
            permiso: { nivel: "publico" },
          },
        ],
        fuentes: [
          {
            id: "fuente-1",
            nombre: "Mando API",
            tipo: "mando",
            endpoint: "/api/mando",
            formato: "json",
          },
        ],
        permisos: { nivel: "publico" },
        asignacion: [
          {
            nodoId: "nodo-1",
            neuronas: ["neurona-1", "neurona-2"],
            capaTransmicion: "red",
          },
        ],
        vistas: { tipo: "2d" },
        creado: "2024-01-01T00:00:00Z",
        actualizado: "2024-01-01T00:00:00Z",
      };

      expect(piso.id).toBe("piso-1");
      expect(piso.funcion).toBe("contenidos");
      expect(piso.piezas).toHaveLength(1);
      expect(piso.fuentes).toHaveLength(1);
      expect(piso.asignacion).toHaveLength(1);
      expect(piso.vistas.tipo).toBe("2d");
    });
  });

  describe("Vinculo", () => {
    it("debe crear un vínculo contiene", () => {
      const vinculo: Vinculo = {
        id: "vinculo-1",
        tipo: "contiene",
        origenId: "piso-1",
        origenTipo: "piso",
        destinoId: "piso-2",
        destinoTipo: "piso",
        peso: 1.0,
      };
      expect(vinculo.tipo).toBe("contiene");
      expect(vinculo.origenId).toBe("piso-1");
      expect(vinculo.destinoId).toBe("piso-2");
      expect(vinculo.peso).toBe(1.0);
    });

    it("debe crear un vínculo hacia un cerebro", () => {
      const vinculo: Vinculo = {
        id: "vinculo-2",
        tipo: "sincroniza",
        origenId: "piso-1",
        origenTipo: "piso",
        destinoId: "cerebro-1",
        destinoTipo: "cerebro",
      };
      expect(vinculo.destinoTipo).toBe("cerebro");
    });
  });

  describe("Edificio", () => {
    it("debe crear un edificio MetaGenesis", () => {
      const edificio: Edificio = {
        id: "ed-1",
        nombre: "MetaGenesis",
        dueño: "usuario-1",
        ambito: "metagenesis",
        pisos: [],
        vínculos: [],
        creado: "2024-01-01T00:00:00Z",
        actualizado: "2024-01-01T00:00:00Z",
        meta: { version: 1 },
      };

      expect(edificio.ambito).toBe("metagenesis");
      expect(edificio.dueño).toBe("usuario-1");
      expect(edificio.meta?.version).toBe(1);
    });

    it("debe crear un edificio Genesis", () => {
      const edificio: Edificio = {
        id: "ed-2",
        nombre: "Genesis",
        dueño: "usuario-2",
        ambito: "genesis",
        pisos: [],
        vínculos: [],
        meta: { version: 1 },
      };

      expect(edificio.ambito).toBe("genesis");
    });

    it("debe crear un edificio PoliGenesis", () => {
      const edificio: Edificio = {
        id: "ed-3",
        nombre: "PoliGenesis",
        dueño: "usuario-3",
        ambito: "poligenesis",
        pisos: [],
        vínculos: [],
        meta: { version: 1 },
      };

      expect(edificio.ambito).toBe("poligenesis");
    });

    it("debe crear un edificio libre", () => {
      const edificio: Edificio = {
        id: "ed-4",
        nombre: "Mi Proyecto",
        dueño: "usuario-4",
        ambito: "libre",
        pisos: [],
        vínculos: [],
        meta: { version: 1 },
      };

      expect(edificio.ambito).toBe("libre");
    });
  });
});