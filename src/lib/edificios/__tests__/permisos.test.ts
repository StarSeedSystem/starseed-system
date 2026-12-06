import { describe, it, expect } from "vitest";
import {
  permisoPorDefecto,
  esPrivado,
  esPublico,
  tienePermiso,
  puedeVer,
  puedeEditar,
  puedeEjecutar,
  agregarPermiso,
  eliminarPermiso,
  permisoMasAmplioEnPieza,
  validarPermisosEdificio,
  crearPermisosPublicos,
  crearPermisosPrivados,
  heredaPermisosDePiso,
} from "../permisos";
import type { Edificio, Piso, Pieza } from "../tipos";

describe("permisos de edificios", () => {
  describe("permisoPorDefecto", () => {
    it("devuelve un array vacío (privado por defecto)", () => {
      expect(permisoPorDefecto()).toEqual([]);
    });
  });

  describe("esPrivado", () => {
    it("devuelve true para permisos vacíos", () => {
      expect(esPrivado([])).toBe(true);
    });

    it("devuelve false para permisos con contenido", () => {
      expect(esPrivado([{ quien: "user1", nivel: "ver" }])).toBe(false);
    });
  });

  describe("esPublico", () => {
    it("devuelve true cuando todos tienen permiso de ver", () => {
      expect(esPublico([{ quien: "user1", nivel: "ver" }])).toBe(true);
      expect(esPublico([
        { quien: "user1", nivel: "ver" },
        { quien: "user2", nivel: "ver" },
      ])).toBe(true);
    });

    it("devuelve false cuando hay permisos de edici\u00f3n", () => {
      expect(esPublico([{ quien: "user1", nivel: "editar" }])).toBe(false);
    });

    it("devuelve false para permisos vac\u00edos", () => {
      expect(esPublico([])).toBe(false);
    });
  });

  describe("tienePermiso", () => {
    const permisos: { quien: string; nivel: "ver" | "editar" | "ejecutar" }[] = [
      { quien: "user1", nivel: "ver" },
      { quien: "user1", nivel: "editar" },
      { quien: "user2", nivel: "ejecutar" },
    ];

    it("devuelve true cuando el usuario tiene el permiso", () => {
      expect(tienePermiso(permisos, "user1", "ver")).toBe(true);
      expect(tienePermiso(permisos, "user1", "editar")).toBe(true);
    });

    it("devuelve false cuando el usuario no tiene el permiso", () => {
      expect(tienePermiso(permisos, "user3", "ver")).toBe(false);
      expect(tienePermiso(permisos, "user1", "ejecutar")).toBe(false);
    });
  });

  describe("puedeVer", () => {
    const permisos = [{ quien: "user1", nivel: "ver" as const }];

    it("devuelve true cuando puede ver", () => {
      expect(puedeVer(permisos, "user1")).toBe(true);
    });

    it("devuelve false cuando no puede ver", () => {
      expect(puedeVer(permisos, "user2")).toBe(false);
    });
  });

  describe("puedeEditar", () => {
    const permisos = [{ quien: "user1", nivel: "editar" as const }];

    it("devuelve true cuando puede editar", () => {
      expect(puedeEditar(permisos, "user1")).toBe(true);
    });

    it("devuelve true cuando puede ejecutar (incluye edici\u00f3n)", () => {
      const permisosEjecutar = [{ quien: "user1", nivel: "ejecutar" as const }];
      expect(puedeEditar(permisosEjecutar, "user1")).toBe(true);
    });
  });

  describe("puedeEjecutar", () => {
    const permisos = [{ quien: "user1", nivel: "ejecutar" as const }];

    it("devuelve true cuando puede ejecutar", () => {
      expect(puedeEjecutar(permisos, "user1")).toBe(true);
    });
  });

  describe("agregarPermiso", () => {
    it("agrega un nuevo permiso", () => {
      const perms = [{ quien: "user1", nivel: "ver" as const }];
      const result = agregarPermiso(perms, "user2", "editar");
      expect(result).toHaveLength(2);
      expect(result).toContainEqual({ quien: "user2", nivel: "editar" });
    });

    it("actualiza permiso existente con nivel diferente", () => {
      const perms = [{ quien: "user1", nivel: "ver" as const }];
      const result = agregarPermiso(perms, "user1", "editar");
      expect(result).toHaveLength(1);
      expect(result[0].nivel).toBe("editar");
    });

    it("no cambia permiso si ya tiene el mismo nivel", () => {
      const perms = [{ quien: "user1", nivel: "editar" as const }];
      const original = [...perms];
      const result = agregarPermiso(perms, "user1", "editar");
      expect(result).toEqual(original);
    });
  });

  describe("eliminarPermiso", () => {
    it("elimina el permiso del usuario", () => {
      const perms = [
        { quien: "user1", nivel: "ver" as const },
        { quien: "user2", nivel: "editar" as const },
      ];
      const result = eliminarPermiso(perms, "user1");
      expect(result).toHaveLength(1);
      expect(result).toEqual([{ quien: "user2", nivel: "editar" }]);
    });
  });

  describe("heredaPermisosDePiso", () => {
    it("hereda permisos del piso cuando la pieza no tiene", () => {
      const piso: Piso = {
        id: "p1",
        nombre: "Piso 1",
        funcion: "desarrollo",
        piezas: [],
        vistas: [{ tipo: "2D", activo: true }],
        permisos: [{ quien: "user1", nivel: "editar" }],
        asignacion: { nodos: [], neuronas: [], capaTransmision: "" },
      };
      const pieza: Pieza = { id: "pieza1", nombre: "Pieza 1", tipo: "carpeta" };

      const result = heredaPermisosDePiso(pieza, piso);
      expect(result.permisos).toEqual([{ quien: "user1", nivel: "editar" }]);
    });

    it("combina permisos: el piso es límite, la pieza no puede excederlo", () => {
      const piso: Piso = {
        id: "p1",
        nombre: "Piso 1",
        funcion: "desarrollo",
        piezas: [],
        vistas: [{ tipo: "2D", activo: true }],
        permisos: [{ quien: "user1", nivel: "editar" }],
        asignacion: { nodos: [], neuronas: [], capaTransmision: "" },
      };
      const pieza: Pieza = {
        id: "pieza1",
        nombre: "Pieza 1",
        tipo: "carpeta",
        permisos: [{ quien: "user2", nivel: "ver" }],
      };

      const result = heredaPermisosDePiso(pieza, piso);
      expect(result.permisos).toContainEqual({ quien: "user1", nivel: "editar" });
      expect(result.permisos).toContainEqual({ quien: "user2", nivel: "ver" });
    });

    it("una pieza ejecutable respeta el límite del piso (no puede ejecutar si el piso solo permite ver)", () => {
      const piso: Piso = {
        id: "p1",
        nombre: "Piso 1",
        funcion: "desarrollo",
        piezas: [],
        vistas: [{ tipo: "2D", activo: true }],
        permisos: [{ quien: "user1", nivel: "ver" }],
        asignacion: { nodos: [], neuronas: [], capaTransmision: "" },
      };
      const piezaEjecutable: Pieza = {
        id: "ej",
        nombre: "Ejecutable",
        tipo: "ejecutable",
        permisos: [{ quien: "user1", nivel: "ejecutar" }],
      };

      const result = heredaPermisosDePiso(piezaEjecutable, piso);
      expect(result.permisos).toEqual([{ quien: "user1", nivel: "ver" }]);
    });

    it("una pieza puede tener menos permisos que el piso", () => {
      const piso: Piso = {
        id: "p1",
        nombre: "Piso 1",
        funcion: "desarrollo",
        piezas: [],
        vistas: [{ tipo: "2D", activo: true }],
        permisos: [{ quien: "user1", nivel: "ejecutar" }],
        asignacion: { nodos: [], neuronas: [], capaTransmision: "" },
      };
      const pieza: Pieza = {
        id: "pieza1",
        nombre: "Pieza 1",
        tipo: "carpeta",
        permisos: [{ quien: "user1", nivel: "ver" }],
      };

      const result = heredaPermisosDePiso(pieza, piso);
      expect(result.permisos).toEqual([{ quien: "user1", nivel: "ver" }]);
    });
  });

  describe("permisoMasAmplioEnPieza", () => {
    it("devuelve los permisos del piso cuando la pieza no tiene permisos", () => {
      const piso: Piso = {
        id: "p1",
        nombre: "Piso 1",
        funcion: "desarrollo",
        piezas: [],
        vistas: [{ tipo: "2D", activo: true }],
        permisos: [{ quien: "user1", nivel: "editar" }],
        asignacion: { nodos: [], neuronas: [], capaTransmision: "" },
      };
      const pieza: Pieza = {
        id: "pieza1",
        nombre: "Pieza 1",
        tipo: "carpeta",
        permisos: [],
      };

      const result = permisoMasAmplioEnPieza(pieza, piso);
      expect(result).toEqual([{ quien: "user1", nivel: "editar" }]);
    });

    it("aplica límite del piso al permiso de la pieza", () => {
      const piso: Piso = {
        id: "p1",
        nombre: "Piso 1",
        funcion: "desarrollo",
        piezas: [],
        vistas: [{ tipo: "2D", activo: true }],
        permisos: [{ quien: "user1", nivel: "editar" }],
        asignacion: { nodos: [], neuronas: [], capaTransmision: "" },
      };
      const pieza: Pieza = {
        id: "pieza1",
        nombre: "Pieza 1",
        tipo: "carpeta",
        permisos: [{ quien: "user1", nivel: "ver" }],
      };

      const result = permisoMasAmplioEnPieza(pieza, piso);
      expect(result).toEqual([{ quien: "user1", nivel: "ver" }]);
    });

    it("una pieza ejecutable respeta el límite del piso (no puede ejecutar si el piso solo permite ver)", () => {
      const piso: Piso = {
        id: "p1",
        nombre: "Piso 1",
        funcion: "desarrollo",
        piezas: [],
        vistas: [{ tipo: "2D", activo: true }],
        permisos: [{ quien: "user1", nivel: "ver" }],
        asignacion: { nodos: [], neuronas: [], capaTransmision: "" },
      };
      const piezaEjecutable: Pieza = {
        id: "ej",
        nombre: "Ejecutable",
        tipo: "ejecutable",
        permisos: [{ quien: "user1", nivel: "ejecutar" }],
      };

      const result = permisoMasAmplioEnPieza(piezaEjecutable, piso);
      expect(result).toEqual([{ quien: "user1", nivel: "ver" }]);
    });
  });

  describe("validarPermisosEdificio", () => {
    const edValido: Edificio = {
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
          permisos: [{ quien: "user1", nivel: "ver" }],
          asignacion: { nodos: [], neuronas: [], capaTransmision: "" },
        },
      ],
      vínculos: [],
      piezas: [],
    };

    it("devuelve true para edificio con permisos válidos", () => {
      expect(validarPermisosEdificio(edValido)).toBe(true);
    });

    it("devuelve false para permisos con nivel inválido", () => {
      const edInvalido = {
        ...edValido,
        pisos: [
          {
            ...edValido.pisos[0],
            permisos: [{ quien: "user1", nivel: "invalido" as unknown as "ver" }],
          },
        ],
      };
      expect(validarPermisosEdificio(edInvalido)).toBe(false);
    });
  });

  describe("crearPermisosPublicos", () => {
    it("crea permisos de ver para cada usuario", () => {
      const result = crearPermisosPublicos(["user1", "user2"]);
      expect(result).toEqual([
        { quien: "user1", nivel: "ver" },
        { quien: "user2", nivel: "ver" },
      ]);
    });
  });

  describe("crearPermisosPrivados", () => {
    it("devuelve array vacío", () => {
      expect(crearPermisosPrivados(["user1", "user2"])).toEqual([]);
    });
  });
});