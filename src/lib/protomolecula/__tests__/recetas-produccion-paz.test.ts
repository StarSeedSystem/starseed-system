import { describe, it, expect } from "vitest";
import {
  RECETAS_PRODUCCION_PAZ,
  recetaPorId,
  recetasPorFormato,
  recetasPorSuperficie,
  validarReceta,
  herramientasDeReceta,
  type RecetaId,
  type RecetaProduccion,
} from "../recetas-produccion-paz";
import { HERRAMIENTAS_DISENO_ABIERTO, type HerramientaCreativa } from "@/lib/library/puente-herramientas-creativas";

const TODAS_LAS_HERRAMIENTAS = new Map<string, HerramientaCreativa>(HERRAMIENTAS_DISENO_ABIERTO.map((h) => [h.id, h]));

describe("recetas de producción creativa abierta", () => {
  it("define exactamente tres recetas con ids esperados", () => {
    expect(RECETAS_PRODUCCION_PAZ).toHaveLength(3);
    const ids = RECETAS_PRODUCCION_PAZ.map((r) => r.id);
    expect(ids).toEqual(["diseno-vectorial-citas-05", "previsualizacion-3d-04", "montaje-abierto-08"]);
  });

  it("cada receta tiene nombre, descripción, formato principal, superficie y pasos", () => {
    for (const receta of RECETAS_PRODUCCION_PAZ) {
      expect(receta.nombre).toBeTypeOf("string");
      expect(receta.nombre.length).toBeGreaterThan(0);
      expect(receta.descripcion).toBeTypeOf("string");
      expect(receta.descripcion.length).toBeGreaterThan(0);
      expect(["vector", "raster", "3d", "video", "timeline", "audio", "pizarra", "color-lut"]).toContain(receta.formatoPrincipal);
      expect(["metagenesis", "genesis", "poligenesis", "protomolecula", "lienzo-universal", "pizarras"]).toContain(receta.superficie);
      expect(receta.pasos.length).toBeGreaterThan(0);
      expect(receta.herramientasIds.length).toBeGreaterThan(0);
    }
  });

  it("los pasos tienen orden creciente y campos requeridos", () => {
    for (const receta of RECETAS_PRODUCCION_PAZ) {
      let ordenAnterior = 0;
      for (const paso of receta.pasos) {
        expect(paso.orden).toBeGreaterThan(ordenAnterior);
        ordenAnterior = paso.orden;
        expect(paso.herramientaId).toBeTypeOf("string");
        expect(paso.formato).toBeTypeOf("string");
        expect(paso.descripcion).toBeTypeOf("string");
        expect(paso.descripcion.length).toBeGreaterThan(0);
      }
    }
  });

  it("cada herramienta usada existe en el catálogo de herramientas creativas", () => {
    for (const receta of RECETAS_PRODUCCION_PAZ) {
      for (const paso of receta.pasos) {
        expect(TODAS_LAS_HERRAMIENTAS.has(paso.herramientaId), `Herramienta ${paso.herramientaId} no existe en el catálogo`).toBe(true);
      }
    }
  });

  it("el formato de cada paso es soportado por la herramienta declarada", () => {
    for (const receta of RECETAS_PRODUCCION_PAZ) {
      for (const paso of receta.pasos) {
        const h = TODAS_LAS_HERRAMIENTAS.get(paso.herramientaId);
        expect(h?.formatos).toContain(paso.formato);
      }
    }
  });

  it("cada herramienta está disponible en la superficie de la receta", () => {
    for (const receta of RECETAS_PRODUCCION_PAZ) {
      for (const paso of receta.pasos) {
        const h = TODAS_LAS_HERRAMIENTAS.get(paso.herramientaId);
        expect(h?.superficies).toContain(receta.superficie);
      }
    }
  });

  it("herramientasIds coincide con las herramientas usadas en los pasos (sin duplicados)", () => {
    for (const receta of RECETAS_PRODUCCION_PAZ) {
      const idsDePasos = Array.from(new Set(receta.pasos.map((p) => p.herramientaId))).sort();
      const idsDeclarados = [...receta.herramientasIds].sort();
      expect(idsDePasos).toEqual(idsDeclarados);
    }
  });

  describe("recetaPorId", () => {
    it("devuelve la receta correcta para cada id válido", () => {
      const ids: RecetaId[] = ["diseno-vectorial-citas-05", "previsualizacion-3d-04", "montaje-abierto-08"];
      for (const id of ids) {
        const receta = recetaPorId(id);
        expect(receta).toBeDefined();
        expect(receta?.id).toBe(id);
      }
    });

    it("devuelve undefined para id inexistente", () => {
      expect(recetaPorId("inexistente" as RecetaId)).toBeUndefined();
    });
  });

  describe("recetasPorFormato", () => {
    it("filtra por formato principal vector", () => {
      const vector = recetasPorFormato("vector");
      expect(vector).toHaveLength(1);
      expect(vector[0].id).toBe("diseno-vectorial-citas-05");
    });

    it("filtra por formato principal 3d", () => {
      const tresD = recetasPorFormato("3d");
      expect(tresD).toHaveLength(1);
      expect(tresD[0].id).toBe("previsualizacion-3d-04");
    });

    it("filtra por formato principal video", () => {
      const video = recetasPorFormato("video");
      expect(video).toHaveLength(1);
      expect(video[0].id).toBe("montaje-abierto-08");
    });

    it("devuelve array vacío para formato sin recetas", () => {
      expect(recetasPorFormato("audio")).toHaveLength(0);
      expect(recetasPorFormato("color-lut")).toHaveLength(0);
    });
  });

  describe("recetasPorSuperficie", () => {
    it("todas las recetas están en superficie protomolecula", () => {
      const proto = recetasPorSuperficie("protomolecula");
      expect(proto).toHaveLength(3);
    });

    it("devuelve array vacío para superficie sin recetas", () => {
      expect(recetasPorSuperficie("genesis")).toHaveLength(0);
      expect(recetasPorSuperficie("pizarras")).toHaveLength(0);
    });
  });

  describe("validarReceta", () => {
    it("valida correctamente las tres recetas definidas", () => {
      for (const receta of RECETAS_PRODUCCION_PAZ) {
        const resultado = validarReceta(receta);
        expect(resultado.ok).toBe(true);
      }
    });

    function recetaInvalida(id: RecetaId, overrides: Partial<RecetaProduccion> = {}): RecetaProduccion {
      return {
        id,
        nombre: "Test",
        descripcion: "Test",
        formatoPrincipal: "vector",
        superficie: "protomolecula",
        herramientasIds: [],
        pasos: [],
        ...overrides,
      };
    }

    it("detecta herramienta inexistente", () => {
      const r = recetaInvalida("diseno-vectorial-citas-05", {
        herramientasIds: ["no-existe"],
        pasos: [{ orden: 1, herramientaId: "no-existe", formato: "vector", descripcion: "Test" }],
      });
      const resultado = validarReceta(r);
      expect(resultado.ok).toBe(false);
      if (!resultado.ok) expect(resultado.errores[0]).toContain("no-existe");
    });

    it("detecta formato no soportado por la herramienta", () => {
      const r = recetaInvalida("diseno-vectorial-citas-05", {
        herramientasIds: ["inkscape"],
        pasos: [{ orden: 1, herramientaId: "inkscape", formato: "audio", descripcion: "Test" }],
      });
      const resultado = validarReceta(r);
      expect(resultado.ok).toBe(false);
      if (!resultado.ok) expect(resultado.errores[0]).toContain("audio");
    });

    it("detecta herramienta no disponible en la superficie", () => {
      const r = recetaInvalida("diseno-vectorial-citas-05", {
        formatoPrincipal: "video",
        superficie: "genesis",
        herramientasIds: ["kdenlive"],
        pasos: [{ orden: 1, herramientaId: "kdenlive", formato: "video", descripcion: "Test" }],
      });
      const resultado = validarReceta(r);
      expect(resultado.ok).toBe(false);
      if (!resultado.ok) expect(resultado.errores[0]).toContain("genesis");
    });

    it("detecta inconsistencia entre herramientasIds y pasos", () => {
      const r = recetaInvalida("diseno-vectorial-citas-05", {
        herramientasIds: ["inkscape", "penpot"],
        pasos: [{ orden: 1, herramientaId: "inkscape", formato: "vector", descripcion: "Test" }],
      });
      const resultado = validarReceta(r);
      expect(resultado.ok).toBe(false);
      if (!resultado.ok) expect(resultado.errores[0]).toContain("herramientasIds");
    });
  });

  describe("herramientasDeReceta", () => {
    it("devuelve las herramientas completas para cada receta", () => {
      for (const receta of RECETAS_PRODUCCION_PAZ) {
        const herramientas = herramientasDeReceta(receta);
        expect(herramientas).toHaveLength(receta.herramientasIds.length);
        for (const h of herramientas) {
          expect(receta.herramientasIds).toContain(h.id);
        }
      }
    });

    it("las herramientas devueltas tienen nombre y formatos correctos", () => {
      const diseno = recetaPorId("diseno-vectorial-citas-05")!;
      const herramientas = herramientasDeReceta(diseno);
      expect(herramientas.map((h) => h.id)).toEqual(["inkscape", "penpot"]);
      expect(herramientas[0].nombre).toBe("Inkscape");
      expect(herramientas[1].nombre).toBe("Penpot");
    });
  });

  describe("contenido específico de cada receta", () => {
    it("Diseño vectorial y citas 05 usa Inkscape y Penpot en orden lógico", () => {
      const receta = recetaPorId("diseno-vectorial-citas-05")!;
      expect(receta.herramientasIds).toEqual(["inkscape", "penpot"]);
      expect(receta.pasos[0].herramientaId).toBe("inkscape");
      expect(receta.pasos[1].herramientaId).toBe("penpot");
      expect(receta.pasos[2].herramientaId).toBe("penpot");
      expect(receta.formatoPrincipal).toBe("vector");
    });

    it("Previsualización 3D 04 usa Blender y OpenTimelineIO", () => {
      const receta = recetaPorId("previsualizacion-3d-04")!;
      expect(receta.herramientasIds).toEqual(["blender", "opentimelineio"]);
      expect(receta.pasos[0].herramientaId).toBe("blender");
      expect(receta.pasos[1].herramientaId).toBe("blender");
      expect(receta.pasos[2].herramientaId).toBe("opentimelineio");
      expect(receta.formatoPrincipal).toBe("3d");
    });

    it("Montaje abierto 08 usa Kdenlive, OpenTimelineIO y FFmpeg", () => {
      const receta = recetaPorId("montaje-abierto-08")!;
      expect(receta.herramientasIds).toEqual(["kdenlive", "opentimelineio", "ffmpeg"]);
      expect(receta.pasos[0].herramientaId).toBe("kdenlive");
      expect(receta.pasos[1].herramientaId).toBe("opentimelineio");
      expect(receta.pasos[2].herramientaId).toBe("ffmpeg");
      expect(receta.pasos[3].herramientaId).toBe("ffmpeg");
      expect(receta.formatoPrincipal).toBe("video");
    });
  });

  describe("regla §0: cero nombres personales en pantalla", () => {
    it("ningún nombre de receta ni descripción contiene nombres propios de persona", () => {
      const nombresProhibidos = ["alex", "maggasukha", "magga", "sukha"];
      for (const receta of RECETAS_PRODUCCION_PAZ) {
        const texto = `${receta.nombre} ${receta.descripcion}`.toLowerCase();
        for (const prohibido of nombresProhibidos) {
          expect(texto).not.toContain(prohibido);
        }
        for (const paso of receta.pasos) {
          const pasoTexto = paso.descripcion.toLowerCase();
          for (const prohibido of nombresProhibidos) {
            expect(pasoTexto).not.toContain(prohibido);
          }
        }
      }
    });
  });
});