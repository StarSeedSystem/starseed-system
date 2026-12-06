import { describe, expect, it } from "vitest";
import {
  PLANTILLAS_PISO,
  crearPisoDesdePlantilla,
  edificioMetaGenesis,
  edificioGenesis,
  edificioPoliGenesis,
  edificiosPorDefecto,
} from "../plantillas";
import type { Edificio, Piso, FuncionPiso } from "../tipos";

const AHORA = 1_700_000_000_000;

describe("plantillas — plantillas de piso y edificios por defecto", () => {
  describe("PLANTILLAS_PISO", () => {
    it("tiene una plantilla por cada función de piso", () => {
      const funciones: FuncionPiso[] = [
        "contenidos",
        "nodos-y-servidores",
        "recursos",
        "operaciones",
        "desarrollo",
        "comunidad",
        "libre",
      ];
      expect(Object.keys(PLANTILLAS_PISO).sort()).toEqual(funciones.sort());
    });

    it("cada plantilla tiene campos requeridos", () => {
      for (const [funcion, plantilla] of Object.entries(PLANTILLAS_PISO)) {
        expect(plantilla.nombre).toBeTruthy();
        expect(plantilla.funcion).toBe(funcion);
        expect(plantilla.descripcion).toBeTruthy();
        expect(Array.isArray(plantilla.carpetas)).toBe(true);
        expect(Array.isArray(plantilla.piezas)).toBe(true);
        for (const c of plantilla.carpetas) {
          expect(c.nombre).toBeTruthy();
          expect(c.fuente).toBeTruthy();
          expect(c.formato).toBeTruthy();
        }
        for (const p of plantilla.piezas) {
          expect(p.nombre).toBeTruthy();
          expect(["comando", "programa", "bot", "agente", "cerebro"]).toContain(p.tipo);
        }
      }
    });

    it("plantilla libre tiene arrays vacíos", () => {
      expect(PLANTILLAS_PISO.libre.carpetas).toHaveLength(0);
      expect(PLANTILLAS_PISO.libre.piezas).toHaveLength(0);
    });
  });

  describe("crearPisoDesdePlantilla", () => {
    it("crea piso con datos de plantilla", () => {
      const plantilla = PLANTILLAS_PISO.contenidos;
      const piso = crearPisoDesdePlantilla("edf-1", plantilla, AHORA);
      expect(piso.id).toMatch(/^pis-/);
      expect(piso.edificioId).toBe("edf-1");
      expect(piso.nombre).toBe(plantilla.nombre);
      expect(piso.funcion).toBe(plantilla.funcion);
      expect(piso.carpetas).toHaveLength(plantilla.carpetas.length);
      expect(piso.piezas).toHaveLength(plantilla.piezas.length);
      expect(piso.vista).toBe("3d");
      expect(piso.capaTransmision).toBe("defecto");
    });

    it("sobrescribe nombre y función si se pasan en plantilla", () => {
      const plantilla = { ...PLANTILLAS_PISO.contenidos, nombre: "Personalizado", funcion: "operaciones" as FuncionPiso };
      const piso = crearPisoDesdePlantilla("edf-1", plantilla, AHORA);
      expect(piso.nombre).toBe("Personalizado");
      expect(piso.funcion).toBe("operaciones");
    });

    it("aplica permiso personalizado y asignaciones", () => {
      const plantilla = {
        ...PLANTILLAS_PISO.contenidos,
        permiso: { ver: "publico" as const },
        asignacionNodos: ["nodo-1"],
        asignacionNeuronas: ["neu-1"],
        capaTransmision: "capa-custom",
        vista: "2d" as const,
      };
      const piso = crearPisoDesdePlantilla("edf-1", plantilla, AHORA);
      expect(piso.permiso.ver).toBe("publico");
      expect(piso.asignacionNodos).toEqual(["nodo-1"]);
      expect(piso.asignacionNeuronas).toEqual(["neu-1"]);
      expect(piso.capaTransmision).toBe("capa-custom");
      expect(piso.vista).toBe("2d");
    });

    it("piezas tienen permiso ejecutar=privado aunque piso sea público", () => {
      const plantilla = { ...PLANTILLAS_PISO.contenidos, permiso: { ver: "publico", editar: "publico", ejecutar: "publico" } };
      const piso = crearPisoDesdePlantilla("edf-1", plantilla, AHORA);
      for (const pieza of piso.piezas) {
        expect(pieza.permiso.ejecutar).toBe("privado");
      }
    });
  });

  describe("edificioMetaGenesis", () => {
    it("crea edificio con 6 pisos y vínculos", () => {
      const e = edificioMetaGenesis("u1", AHORA);
      expect(e.nombre).toBe("MetaGenesis");
      expect(e.ambito).toBe("metagenesis");
      expect(e.duenio).toBe("u1");
      expect(e.pisos).toHaveLength(6);
      expect(e.vinculos.length).toBeGreaterThanOrEqual(5);
    });

    it("pisos tienen nombres esperados", () => {
      const e = edificioMetaGenesis("u1", AHORA);
      const nombres = e.pisos.map((p) => p.nombre).sort();
      expect(nombres).toEqual(["Biblioteca", "Dirección", "Enjambre", "Nodos", "Pruebas", "Publicación"].sort());
    });

    it("pisos tienen funciones correctas", () => {
      const e = edificioMetaGenesis("u1", AHORA);
      const porNombre = Object.fromEntries(e.pisos.map((p) => [p.nombre, p.funcion]));
      expect(porNombre["Dirección"]).toBe("operaciones");
      expect(porNombre["Enjambre"]).toBe("operaciones");
      expect(porNombre["Pruebas"]).toBe("desarrollo");
      expect(porNombre["Publicación"]).toBe("operaciones");
      expect(porNombre["Nodos"]).toBe("nodos-y-servidores");
      expect(porNombre["Biblioteca"]).toBe("contenidos");
    });

    it("vínculos conectan pisos correctamente", () => {
      const e = edificioMetaGenesis("u1", AHORA);
      const porNombre = Object.fromEntries(e.pisos.map((p) => [p.nombre, p.id]));
      const dir = porNombre["Dirección"];
      const enj = porNombre["Enjambre"];
      const pru = porNombre["Pruebas"];
      const pub = porNombre["Publicación"];
      const nod = porNombre["Nodos"];
      const bib = porNombre["Biblioteca"];

      const vDirEnj = e.vinculos.find((v) => v.origenId === dir && v.destinoId === enj && v.tipo === "contiene");
      expect(vDirEnj).toBeTruthy();

      const vDirPru = e.vinculos.find((v) => v.origenId === dir && v.destinoId === pru && v.tipo === "alimenta");
      expect(vDirPru).toBeTruthy();

      const vEnjPub = e.vinculos.find((v) => v.origenId === enj && v.destinoId === pub && v.tipo === "ejecuta");
      expect(vEnjPub).toBeTruthy();

      const vNodDir = e.vinculos.find((v) => v.origenId === nod && v.destinoId === dir && v.tipo === "sincroniza");
      expect(vNodDir).toBeTruthy();

      const vBibDir = e.vinculos.find((v) => v.origenId === bib && v.destinoId === dir && v.tipo === "refleja");
      expect(vBibDir).toBeTruthy();
    });

    it("carpetas de pisos leen de /api/mando/*", () => {
      const e = edificioMetaGenesis("u1", AHORA);
      for (const piso of e.pisos) {
        for (const carpeta of piso.carpetas) {
          expect(carpeta.fuente).toMatch(/^\/api\/mando\//);
        }
      }
    });
  });

  describe("edificioGenesis", () => {
    it("crea edificio personal con 7 pisos", () => {
      const e = edificioGenesis("u1", AHORA);
      expect(e.nombre).toBe("Genesis");
      expect(e.ambito).toBe("genesis");
      expect(e.pisos).toHaveLength(7);
    });

    it("tiene pisos esperados", () => {
      const e = edificioGenesis("u1", AHORA);
      const nombres = e.pisos.map((p) => p.nombre).sort();
      expect(nombres).toEqual([
        "Mi Tablero",
        "Mis Neuronas",
        "Mis Recursos",
        "Mis Agentes",
        "Mi Código",
        "Mi Comunidad",
        "Libre",
      ].sort());
    });

    it("tiene vínculos entre pisos", () => {
      const e = edificioGenesis("u1", AHORA);
      expect(e.vinculos.length).toBeGreaterThanOrEqual(4);
    });
  });

  describe("edificioPoliGenesis", () => {
    it("crea edificio de grupo con 7 pisos", () => {
      const e = edificioPoliGenesis("u1", AHORA);
      expect(e.nombre).toBe("PoliGenesis");
      expect(e.ambito).toBe("poligenesis");
      expect(e.pisos).toHaveLength(7);
    });

    it("tiene pisos esperados", () => {
      const e = edificioPoliGenesis("u1", AHORA);
      const nombres = e.pisos.map((p) => p.nombre).sort();
      expect(nombres).toEqual([
        "Gobernanza",
        "Recursos Comunes",
        "Proyectos",
        "Infraestructura",
        "Memoria Colectiva",
        "Operaciones",
        "Libre",
      ].sort());
    });

    it("tiene vínculos entre pisos", () => {
      const e = edificioPoliGenesis("u1", AHORA);
      expect(e.vinculos.length).toBeGreaterThanOrEqual(5);
    });
  });

  describe("edificiosPorDefecto", () => {
    it("devuelve los tres edificios", () => {
      const edificios = edificiosPorDefecto("u1", AHORA);
      expect(edificios).toHaveLength(3);
      const nombres = edificios.map((e) => e.nombre).sort();
      expect(nombres).toEqual(["Genesis", "MetaGenesis", "PoliGenesis"].sort());
      expect(edificios.every((e) => e.duenio === "u1")).toBe(true);
    });

    it("cada edificio pasa validación básica", () => {
      const edificios = edificiosPorDefecto("u1", AHORA);
      for (const e of edificios) {
        expect(e.pisos.length).toBeGreaterThan(0);
        const ids = new Set(e.pisos.map((p) => p.id));
        expect(ids.size).toBe(e.pisos.length);
        for (const v of e.vinculos) {
          if (v.origenTipo === "piso") expect(ids.has(v.origenId)).toBe(true);
          if (v.destinoTipo === "piso") expect(ids.has(v.destinoId)).toBe(true);
        }
      }
    });
  });
});