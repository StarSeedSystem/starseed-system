import { describe, expect, it } from "vitest";
import {
  crearEdificio,
  renombrarEdificio,
  actualizarDescripcionEdificio,
  añadirPiso,
  renombrarPiso,
  actualizarPiso,
  quitarPiso,
  añadirCarpeta,
  quitarCarpeta,
  añadirPieza,
  actualizarPieza,
  quitarPieza,
  añadirVinculo,
  quitarVinculo,
  validarEdificio,
  vecinosDePiso,
  pisosPorFuncion,
  pisosDeNodo,
  pisosDeNeurona,
  vinculosDePiso,
  vinculosEntrePisos,
  obtenerPiso,
  obtenerPieza,
  obtenerCarpeta,
} from "../modelo";
import type { Edificio, Piso, PiezaEjecutable, FuncionPiso, PermisoPiso } from "../tipos";

const AHORA = 1_700_000_000_000;

describe("modelo — operaciones puras sobre edificios", () => {
  describe("crearEdificio", () => {
    it("crea edificio con valores por defecto", () => {
      const e = crearEdificio("u1", "Mi Edificio", "libre", "Descripción", AHORA);
      expect(e.id).toMatch(/^edf-/);
      expect(e.duenio).toBe("u1");
      expect(e.nombre).toBe("Mi Edificio");
      expect(e.descripcion).toBe("Descripción");
      expect(e.ambito).toBe("libre");
      expect(e.pisos).toHaveLength(0);
      expect(e.vinculos).toHaveLength(0);
      expect(e.creadoEn).toBe(AHORA);
      expect(e.actualizadoEn).toBe(AHORA);
    });

    it("recorta nombre y descripción", () => {
      const e = crearEdificio("u1", "  Nombre   muy   largo  ".repeat(5), "libre", "Desc".repeat(100), AHORA);
      expect(e.nombre.length).toBeLessThanOrEqual(80);
      expect(e.descripcion.length).toBeLessThanOrEqual(500);
    });

    it("nombre vacío cae a fallback", () => {
      const e = crearEdificio("u1", "   ", "libre", "", AHORA);
      expect(e.nombre).toBe("Edificio sin nombre");
    });
  });

  describe("renombrarEdificio", () => {
    it("cambia nombre y actualiza timestamp", () => {
      const e = crearEdificio("u1", "Original", "libre", "", AHORA);
      const e2 = renombrarEdificio(e, "Nuevo Nombre", AHORA + 100);
      expect(e2.nombre).toBe("Nuevo Nombre");
      expect(e2.actualizadoEn).toBe(AHORA + 100);
      expect(e2.id).toBe(e.id);
    });
  });

  describe("añadirPiso", () => {
    it("añade piso con función y valores por defecto", () => {
      const e = crearEdificio("u1", "Ed", "libre", "", AHORA);
      const e2 = añadirPiso(e, "Piso 1", "contenidos", "Desc", AHORA + 1);
      expect(e2.pisos).toHaveLength(1);
      const p = e2.pisos[0];
      expect(p.id).toMatch(/^pis-/);
      expect(p.edificioId).toBe(e.id);
      expect(p.nombre).toBe("Piso 1");
      expect(p.funcion).toBe("contenidos");
      expect(p.vista).toBe("3d");
      expect(p.permiso.ver).toBe("privado");
      expect(p.carpetas).toHaveLength(0);
      expect(p.piezas).toHaveLength(0);
    });

    it("piso sin nombre usa etiqueta de función", () => {
      const e = crearEdificio("u1", "Ed", "libre", "", AHORA);
      const e2 = añadirPiso(e, "   ", "nodos-y-servidores", "", AHORA + 1);
      expect(e2.pisos[0].nombre).toBe("Nodos y servidores");
    });
  });

  describe("renombrarPiso", () => {
    it("renombra piso existente", () => {
      const e = crearEdificio("u1", "Ed", "libre", "", AHORA);
      const e2 = añadirPiso(e, "Original", "contenidos", "", AHORA);
      const pisoId = e2.pisos[0].id;
      const e3 = renombrarPiso(e2, pisoId, "Renombrado", AHORA + 10);
      expect(e3.pisos[0].nombre).toBe("Renombrado");
      expect(e3.actualizadoEn).toBe(AHORA + 10);
    });

    it("piso inexistente no cambia nada", () => {
      const e = crearEdificio("u1", "Ed", "libre", "", AHORA);
      const e2 = añadirPiso(e, "P1", "contenidos", "", AHORA);
      const e3 = renombrarPiso(e2, "piso-inexistente", "Nuevo", AHORA + 10);
      expect(e3.pisos[0].nombre).toBe("P1");
    });
  });

  describe("actualizarPiso", () => {
    it("actualiza campos parciales", () => {
      const e = crearEdificio("u1", "Ed", "libre", "", AHORA);
      const e2 = añadirPiso(e, "P1", "contenidos", "", AHORA);
      const pisoId = e2.pisos[0].id;
      const e3 = actualizarPiso(e2, pisoId, { descripcion: "Nueva desc", vista: "2d", capaTransmision: "capa1" }, AHORA + 10);
      const p = e3.pisos[0];
      expect(p.descripcion).toBe("Nueva desc");
      expect(p.vista).toBe("2d");
      expect(p.capaTransmision).toBe("capa1");
    });

    it("actualiza arrays deduplicando", () => {
      const e = crearEdificio("u1", "Ed", "libre", "", AHORA);
      const e2 = añadirPiso(e, "P1", "contenidos", "", AHORA);
      const pisoId = e2.pisos[0].id;
      const e3 = actualizarPiso(e2, pisoId, { asignacionNodos: ["n1", "n2", "n1"] }, AHORA + 10);
      expect(e3.pisos[0].asignacionNodos).toEqual(["n1", "n2"]);
    });

    it("actualiza permiso mezclando con actual", () => {
      const e = crearEdificio("u1", "Ed", "libre", "", AHORA);
      const e2 = añadirPiso(e, "P1", "contenidos", "", AHORA);
      const pisoId = e2.pisos[0].id;
      const e3 = actualizarPiso(e2, pisoId, { permiso: { ver: "publico" } }, AHORA + 10);
      expect(e3.pisos[0].permiso.ver).toBe("publico");
      expect(e3.pisos[0].permiso.editar).toBe("privado");
    });
  });

  describe("quitarPiso", () => {
    it("elimina piso y sus vínculos", () => {
      const e = crearEdificio("u1", "Ed", "libre", "", AHORA);
      const e2 = añadirPiso(e, "P1", "contenidos", "", AHORA);
      const e3 = añadirPiso(e2, "P2", "operaciones", "", AHORA);
      const p1Id = e3.pisos[0].id;
      const p2Id = e3.pisos[1].id;
      const e4 = añadirVinculo(e3, "contiene", "piso", p1Id, "piso", p2Id, "", AHORA);
      const e5 = quitarPiso(e4, p1Id, AHORA + 10);
      expect(e5.pisos).toHaveLength(1);
      expect(e5.pisos[0].id).toBe(p2Id);
      expect(e5.vinculos).toHaveLength(0);
    });
  });

  describe("carpetas", () => {
    it("añade y quita carpetas", () => {
      const e = crearEdificio("u1", "Ed", "libre", "", AHORA);
      const e2 = añadirPiso(e, "P1", "contenidos", "", AHORA);
      const pisoId = e2.pisos[0].id;
      const e3 = añadirCarpeta(e2, pisoId, "Carpeta 1", "/api/fuente", "json", "Desc", AHORA + 1);
      expect(e3.pisos[0].carpetas).toHaveLength(1);
      expect(e3.pisos[0].carpetas[0].fuente).toBe("/api/fuente");
      const carpetaId = e3.pisos[0].carpetas[0].id;
      const e4 = quitarCarpeta(e3, pisoId, carpetaId, AHORA + 2);
      expect(e4.pisos[0].carpetas).toHaveLength(0);
    });

    it("piso inexistente no cambia nada", () => {
      const e = crearEdificio("u1", "Ed", "libre", "", AHORA);
      const e2 = añadirCarpeta(e, "piso-inexistente", "C", "/api", "json", "", AHORA);
      expect(e2.pisos).toHaveLength(0);
    });
  });

  describe("piezas ejecutables", () => {
    it("añade pieza con permiso heredado y ejecutar=privado", () => {
      const e = crearEdificio("u1", "Ed", "libre", "", AHORA);
      const e2 = añadirPiso(e, "P1", "contenidos", "", AHORA);
      const pisoId = e2.pisos[0].id;
      const e3 = añadirPieza(e2, pisoId, "Mi Comando", "comando", "Desc", { key: "val" }, AHORA + 1);
      const pieza = e3.pisos[0].piezas[0];
      expect(pieza.nombre).toBe("Mi Comando");
      expect(pieza.tipo).toBe("comando");
      expect(pieza.configuracion).toEqual({ key: "val" });
      expect(pieza.permiso.ejecutar).toBe("privado");
    });

    it("actualiza pieza sin elevar permiso de ejecución sobre el piso", () => {
      const e = crearEdificio("u1", "Ed", "libre", "", AHORA);
      const e2 = añadirPiso(e, "P1", "contenidos", "", AHORA);
      const pisoId = e2.pisos[0].id;
      const e3 = añadirPieza(e2, pisoId, "Pieza", "comando", "", {}, AHORA + 1);
      const piezaId = e3.pisos[0].piezas[0].id;
      const e4 = actualizarPieza(e3, pisoId, piezaId, { permiso: { ejecutar: "publico" } }, AHORA + 2);
      expect(e4.pisos[0].piezas[0].permiso.ejecutar).toBe("privado");
    });

    it("actualiza otros campos de pieza", () => {
      const e = crearEdificio("u1", "Ed", "libre", "", AHORA);
      const e2 = añadirPiso(e, "P1", "contenidos", "", AHORA);
      const pisoId = e2.pisos[0].id;
      const e3 = añadirPieza(e2, pisoId, "Original", "comando", "", {}, AHORA + 1);
      const piezaId = e3.pisos[0].piezas[0].id;
      const e4 = actualizarPieza(e3, pisoId, piezaId, { nombre: "Nuevo", descripcion: "Desc", configuracion: { x: 1 } }, AHORA + 2);
      const p = e4.pisos[0].piezas[0];
      expect(p.nombre).toBe("Nuevo");
      expect(p.descripcion).toBe("Desc");
      expect(p.configuracion).toEqual({ x: 1 });
    });

    it("quita pieza", () => {
      const e = crearEdificio("u1", "Ed", "libre", "", AHORA);
      const e2 = añadirPiso(e, "P1", "contenidos", "", AHORA);
      const pisoId = e2.pisos[0].id;
      const e3 = añadirPieza(e2, pisoId, "A", "comando", "", {}, AHORA + 1);
      const e4 = añadirPieza(e3, pisoId, "B", "programa", "", {}, AHORA + 2);
      const piezaId = e4.pisos[0].piezas[0].id;
      const e5 = quitarPieza(e4, pisoId, piezaId, AHORA + 3);
      expect(e5.pisos[0].piezas).toHaveLength(1);
      expect(e5.pisos[0].piezas[0].nombre).toBe("B");
    });
  });

  describe("vínculos", () => {
    it("añade vínculo entre pisos", () => {
      const e = crearEdificio("u1", "Ed", "libre", "", AHORA);
      const e2 = añadirPiso(e, "P1", "contenidos", "", AHORA);
      const e3 = añadirPiso(e2, "P2", "operaciones", "", AHORA);
      const p1Id = e3.pisos[0].id;
      const p2Id = e3.pisos[1].id;
      const e4 = añadirVinculo(e3, "contiene", "piso", p1Id, "piso", p2Id, "P1 contiene P2", AHORA + 1);
      expect(e4.vinculos).toHaveLength(1);
      const v = e4.vinculos[0];
      expect(v.tipo).toBe("contiene");
      expect(v.origenTipo).toBe("piso");
      expect(v.origenId).toBe(p1Id);
      expect(v.destinoTipo).toBe("piso");
      expect(v.destinoId).toBe(p2Id);
    });

    it("añade vínculo a cerebro/carpeta/archivo/edificio", () => {
      const e = crearEdificio("u1", "Ed", "libre", "", AHORA);
      const e2 = añadirPiso(e, "P1", "contenidos", "", AHORA);
      const p1Id = e2.pisos[0].id;
      const e3 = añadirVinculo(e2, "refleja", "piso", p1Id, "cerebro", "cerebro-1", "", AHORA);
      const e4 = añadirVinculo(e3, "sincroniza", "carpeta", "carpeta-1", "piso", p1Id, "", AHORA);
      expect(e4.vinculos).toHaveLength(2);
    });

    it("quita vínculo", () => {
      const e = crearEdificio("u1", "Ed", "libre", "", AHORA);
      const e2 = añadirPiso(e, "P1", "contenidos", "", AHORA);
      const e3 = añadirPiso(e2, "P2", "operaciones", "", AHORA);
      const p1Id = e3.pisos[0].id;
      const p2Id = e3.pisos[1].id;
      const e4 = añadirVinculo(e3, "contiene", "piso", p1Id, "piso", p2Id, "", AHORA);
      const vinculoId = e4.vinculos[0].id;
      const e5 = quitarVinculo(e4, vinculoId, AHORA + 1);
      expect(e5.vinculos).toHaveLength(0);
    });
  });

  describe("validarEdificio", () => {
    it("edificio válido pasa", () => {
      const e = crearEdificio("u1", "Ed", "libre", "", AHORA);
      const e2 = añadirPiso(e, "P1", "contenidos", "", AHORA);
      const e3 = añadirPiso(e2, "P2", "operaciones", "", AHORA);
      const p1Id = e3.pisos[0].id;
      const p2Id = e3.pisos[1].id;
      const e4 = añadirVinculo(e3, "contiene", "piso", p1Id, "piso", p2Id, "", AHORA);
      const r = validarEdificio(e4);
      expect(r.ok).toBe(true);
    });

    it("detecta IDs de piso duplicados", () => {
      const e = crearEdificio("u1", "Ed", "libre", "", AHORA);
      const p1: Piso = {
        id: "pis-dup",
        edificioId: e.id,
        nombre: "P1",
        descripcion: "",
        funcion: "contenidos",
        carpetas: [],
        piezas: [],
        permiso: { ver: "privado", editar: "privado", ejecutar: "privado" },
        asignacionNodos: [],
        asignacionNeuronas: [],
        capaTransmision: "defecto",
        vista: "3d",
        creadoEn: AHORA,
        actualizadoEn: AHORA,
      };
      const p2: Piso = { ...p1, id: "pis-dup" };
      const edificioConDup = { ...e, pisos: [p1, p2] } as Edificio;
      const r = validarEdificio(edificioConDup);
      expect(r.ok).toBe(false);
      expect(r.errores.some((err) => err.includes("duplicados"))).toBe(true);
    });

    it("detecta vínculo a piso inexistente (origen huérfano)", () => {
      const e = crearEdificio("u1", "Ed", "libre", "", AHORA);
      const e2 = añadirPiso(e, "P1", "contenidos", "", AHORA);
      const p1Id = e2.pisos[0].id;
      const e3 = añadirVinculo(e2, "contiene", "piso", "piso-inexistente", "piso", p1Id, "", AHORA);
      const r = validarEdificio(e3);
      expect(r.ok).toBe(false);
      expect(r.errores.some((err) => err.includes("origen") && err.includes("no existe"))).toBe(true);
    });

    it("detecta vínculo a piso inexistente (destino huérfano)", () => {
      const e = crearEdificio("u1", "Ed", "libre", "", AHORA);
      const e2 = añadirPiso(e, "P1", "contenidos", "", AHORA);
      const p1Id = e2.pisos[0].id;
      const e3 = añadirVinculo(e2, "contiene", "piso", p1Id, "piso", "piso-inexistente", "", AHORA);
      const r = validarEdificio(e3);
      expect(r.ok).toBe(false);
      expect(r.errores.some((err) => err.includes("destino") && err.includes("no existe"))).toBe(true);
    });

    it("detecta pieza con permiso ejecutar más amplio que su piso", () => {
      const e = crearEdificio("u1", "Ed", "libre", "", AHORA);
      const e2 = añadirPiso(e, "P1", "contenidos", "", AHORA);
      const pisoId = e2.pisos[0].id;
      const piezaConPermisoAmplio = {
        id: "pza-test",
        nombre: "Pieza",
        tipo: "comando" as const,
        descripcion: "",
        permiso: { ver: "privado", editar: "privado", ejecutar: "publico" as const },
        configuracion: {},
        creadoEn: AHORA,
        actualizadoEn: AHORA,
      };
      const pisoConPieza = {
        ...e2.pisos[0],
        piezas: [piezaConPermisoAmplio],
      };
      const e3 = { ...e2, pisos: [pisoConPieza] } as Edificio;
      const r = validarEdificio(e3);
      expect(r.ok).toBe(false);
      expect(r.errores.some((err) => err.includes("permiso ejecutar más amplio"))).toBe(true);
    });

    it("detecta piso con edificioId incorrecto", () => {
      const e = crearEdificio("u1", "Ed", "libre", "", AHORA);
      const e2 = añadirPiso(e, "P1", "contenidos", "", AHORA);
      const pisoMal = { ...e2.pisos[0], edificioId: "otro-edificio" } as Piso;
      const edificioMal = { ...e2, pisos: [pisoMal] } as Edificio;
      const r = validarEdificio(edificioMal);
      expect(r.ok).toBe(false);
      expect(r.errores.some((err) => err.includes("edificioId no coincide"))).toBe(true);
    });
  });

  describe("consultas del grafo", () => {
    it("vecinosDePiso devuelve pisos conectados por cualquier dirección", () => {
      const e = crearEdificio("u1", "Ed", "libre", "", AHORA);
      const e2 = añadirPiso(e, "P1", "contenidos", "", AHORA);
      const e3 = añadirPiso(e2, "P2", "operaciones", "", AHORA);
      const e4 = añadirPiso(e3, "P3", "desarrollo", "", AHORA);
      const p1Id = e4.pisos[0].id;
      const p2Id = e4.pisos[1].id;
      const p3Id = e4.pisos[2].id;
      const e5 = añadirVinculo(e4, "contiene", "piso", p1Id, "piso", p2Id, "", AHORA);
      const e6 = añadirVinculo(e5, "alimenta", "piso", p3Id, "piso", p1Id, "", AHORA);
      const vecinos = vecinosDePiso(e6, p1Id);
      expect(vecinos.map((v) => v.id).sort()).toEqual([p2Id, p3Id].sort());
    });

    it("pisosPorFuncion filtra correctamente", () => {
      const e = crearEdificio("u1", "Ed", "libre", "", AHORA);
      const e2 = añadirPiso(e, "P1", "contenidos", "", AHORA);
      const e3 = añadirPiso(e2, "P2", "contenidos", "", AHORA);
      const e4 = añadirPiso(e3, "P3", "operaciones", "", AHORA);
      const contenidos = pisosPorFuncion(e4, "contenidos");
      expect(contenidos).toHaveLength(2);
      expect(contenidos.every((p) => p.funcion === "contenidos")).toBe(true);
    });

    it("pisosDeNodo y pisosDeNeurona filtran por asignación", () => {
      const e = crearEdificio("u1", "Ed", "libre", "", AHORA);
      const e2 = añadirPiso(e, "P1", "contenidos", "", AHORA);
      const e3 = añadirPiso(e2, "P2", "operaciones", "", AHORA);
      const p1Id = e3.pisos[0].id;
      const p2Id = e3.pisos[1].id;
      const e4 = actualizarPiso(e3, p1Id, { asignacionNodos: ["nodo-1"], asignacionNeuronas: ["neu-1"] }, AHORA);
      const e5 = actualizarPiso(e4, p2Id, { asignacionNodos: ["nodo-2"], asignacionNeuronas: ["neu-1"] }, AHORA);
      expect(pisosDeNodo(e5, "nodo-1")).toHaveLength(1);
      expect(pisosDeNeurona(e5, "neu-1")).toHaveLength(2);
    });

    it("vinculosDePiso y vinculosEntrePisos", () => {
      const e = crearEdificio("u1", "Ed", "libre", "", AHORA);
      const e2 = añadirPiso(e, "P1", "contenidos", "", AHORA);
      const e3 = añadirPiso(e2, "P2", "operaciones", "", AHORA);
      const e4 = añadirPiso(e3, "P3", "desarrollo", "", AHORA);
      const p1Id = e4.pisos[0].id;
      const p2Id = e4.pisos[1].id;
      const p3Id = e4.pisos[2].id;
      const e5 = añadirVinculo(e4, "contiene", "piso", p1Id, "piso", p2Id, "", AHORA);
      const e6 = añadirVinculo(e5, "alimenta", "piso", p2Id, "piso", p3Id, "", AHORA);
      const e7 = añadirVinculo(e6, "sincroniza", "piso", p3Id, "piso", p1Id, "", AHORA);
      expect(vinculosDePiso(e7, p1Id)).toHaveLength(2);
      expect(vinculosEntrePisos(e7, p1Id, p2Id)).toHaveLength(1);
      expect(vinculosEntrePisos(e7, p2Id, p3Id)).toHaveLength(1);
      expect(vinculosEntrePisos(e7, p1Id, p3Id)).toHaveLength(1);
    });

    it("obtenerPiso, obtenerPieza, obtenerCarpeta", () => {
      const e = crearEdificio("u1", "Ed", "libre", "", AHORA);
      const e2 = añadirPiso(e, "P1", "contenidos", "", AHORA);
      const pisoId = e2.pisos[0].id;
      const e3 = añadirCarpeta(e2, pisoId, "C1", "/api", "json", "", AHORA);
      const e4 = añadirPieza(e3, pisoId, "Pieza1", "comando", "", {}, AHORA);
      const carpetaId = e4.pisos[0].carpetas[0].id;
      const piezaId = e4.pisos[0].piezas[0].id;
      expect(obtenerPiso(e4, pisoId)?.id).toBe(pisoId);
      expect(obtenerPiso(e4, "inexistente")).toBeUndefined();
      expect(obtenerCarpeta(e4, pisoId, carpetaId)?.id).toBe(carpetaId);
      expect(obtenerCarpeta(e4, pisoId, "inexistente")).toBeUndefined();
      expect(obtenerPieza(e4, pisoId, piezaId)?.id).toBe(piezaId);
      expect(obtenerPieza(e4, pisoId, "inexistente")).toBeUndefined();
    });
  });
});