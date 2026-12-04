import { describe, it, expect } from "vitest";
import {
  RECETAS_PRODUCCION_PAZ,
  recetaPorId,
  recetasPorSuperficie,
  recetasPorHerramienta,
  validarReceta,
  todasValidadas,
  type RecetaProduccion,
  type PasoReceta,
} from "../recetas-produccion-paz";
import { HERRAMIENTAS_DISENO_ABIERTO } from "@/lib/library/puente-herramientas-creativas";

const idsHerramientas = new Set(HERRAMIENTAS_DISENO_ABIERTO.map((h) => h.id));

describe("recetas de producción PAZ", () => {
  it("define exactamente tres recetas", () => {
    expect(RECETAS_PRODUCCION_PAZ).toHaveLength(3);
  });

  it("cada receta tiene id, titulo, descripcion, superficie, formatoSalida, herramientas, pasos y verificada", () => {
    for (const r of RECETAS_PRODUCCION_PAZ) {
      expect(r.id).toBeTypeOf("string");
      expect(r.titulo).toBeTypeOf("string");
      expect(r.descripcion).toBeTypeOf("string");
      expect(["protomolecula", "lienzo-universal", "genesis", "poligenesis", "metagenesis", "pizarras"]).toContain(r.superficie);
      expect(r.formatoSalida).toBeTypeOf("string");
      expect(Array.isArray(r.herramientas)).toBe(true);
      expect(r.herramientas.length).toBeGreaterThan(0);
      expect(Array.isArray(r.pasos)).toBe(true);
      expect(r.pasos.length).toBeGreaterThan(0);
      expect(r.verificada).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });

  it("los ids de receta son únicos", () => {
    const ids = RECETAS_PRODUCCION_PAZ.map((r) => r.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("todas las herramientas declaradas existen en puente-herramientas-creativas", () => {
    for (const r of RECETAS_PRODUCCION_PAZ) {
      for (const hId of r.herramientas) {
        expect(idsHerramientas.has(hId), `Herramienta ${hId} no existe en el catálogo`).toBe(true);
      }
    }
  });

  it("cada paso referencia una herramienta declarada en la receta", () => {
    for (const r of RECETAS_PRODUCCION_PAZ) {
      const declaradas = new Set(r.herramientas);
      for (const paso of r.pasos) {
        expect(declaradas.has(paso.herramientaId), `Paso ${paso.orden}: ${paso.herramientaId} no declarada`).toBe(true);
        expect(paso.orden).toBeGreaterThan(0);
        expect(paso.accion).toBeTypeOf("string");
      }
    }
  });

  it("los pasos están ordenados secuencialmente desde 1", () => {
    for (const r of RECETAS_PRODUCCION_PAZ) {
      const ordenes = r.pasos.map((p) => p.orden).sort((a, b) => a - b);
      for (let i = 0; i < ordenes.length; i++) {
        expect(ordenes[i]).toBe(i + 1);
      }
    }
  });

  describe("recetaPorId", () => {
    it("devuelve la receta vectorial-citas-05", () => {
      const r = recetaPorId("vectorial-citas-05");
      expect(r).toBeDefined();
      expect(r?.id).toBe("vectorial-citas-05");
      expect(r?.herramientas).toEqual(["inkscape", "penpot"]);
      expect(r?.formatoSalida).toBe("svg");
    });

    it("devuelve la receta previsualizacion-3d-04", () => {
      const r = recetaPorId("previsualizacion-3d-04");
      expect(r).toBeDefined();
      expect(r?.id).toBe("previsualizacion-3d-04");
      expect(r?.herramientas).toEqual(["blender", "materialx"]);
      expect(r?.formatoSalida).toBe("png");
    });

    it("devuelve la receta montaje-abierto-08", () => {
      const r = recetaPorId("montaje-abierto-08");
      expect(r).toBeDefined();
      expect(r?.id).toBe("montaje-abierto-08");
      expect(r?.herramientas).toEqual(["kdenlive", "opentimelineio", "ffmpeg"]);
      expect(r?.formatoSalida).toBe("mp4");
    });

    it("devuelve undefined para id inexistente", () => {
      expect(recetaPorId("no-existe")).toBeUndefined();
    });
  });

  describe("recetasPorSuperficie", () => {
    it("filtra por protomolecula", () => {
      const r = recetasPorSuperficie("protomolecula");
      expect(r).toHaveLength(3);
    });

    it("devuelve array vacío para superficie sin recetas", () => {
      expect(recetasPorSuperficie("pizarras")).toHaveLength(0);
    });
  });

  describe("recetasPorHerramienta", () => {
    it("encuentra recetas que usan inkscape", () => {
      const r = recetasPorHerramienta("inkscape");
      expect(r).toHaveLength(1);
      expect(r[0].id).toBe("vectorial-citas-05");
    });

    it("encuentra recetas que usan blender", () => {
      const r = recetasPorHerramienta("blender");
      expect(r).toHaveLength(1);
      expect(r[0].id).toBe("previsualizacion-3d-04");
    });

    it("encuentra recetas que usan kdenlive", () => {
      const r = recetasPorHerramienta("kdenlive");
      expect(r).toHaveLength(1);
      expect(r[0].id).toBe("montaje-abierto-08");
    });

    it("devuelve array vacío para herramienta no usada", () => {
      expect(recetasPorHerramienta("audacity")).toHaveLength(0);
    });
  });

  describe("validarReceta", () => {
    it("valida correctamente la receta vectorial-citas-05", () => {
      const r = recetaPorId("vectorial-citas-05")!;
      expect(validarReceta(r)).toEqual({ ok: true });
    });

    it("valida correctamente la receta previsualizacion-3d-04", () => {
      const r = recetaPorId("previsualizacion-3d-04")!;
      expect(validarReceta(r)).toEqual({ ok: true });
    });

    it("valida correctamente la receta montaje-abierto-08", () => {
      const r = recetaPorId("montaje-abierto-08")!;
      expect(validarReceta(r)).toEqual({ ok: true });
    });

    it("detecta herramienta no registrada", () => {
      const invalida: RecetaProduccion = {
        ...RECETAS_PRODUCCION_PAZ[0],
        id: "invalida",
        herramientas: ["herramienta-inexistente"],
        pasos: [{ orden: 1, herramientaId: "herramienta-inexistente", accion: "test" }],
      };
      const v = validarReceta(invalida);
      expect(v.ok).toBe(false);
      if (!v.ok) expect(v.errores.some((e) => e.includes("herramienta-inexistente"))).toBe(true);
    });

    it("detecta paso con herramienta no declarada en la receta", () => {
      const invalida: RecetaProduccion = {
        ...RECETAS_PRODUCCION_PAZ[0],
        id: "invalida",
        herramientas: ["inkscape"],
        pasos: [{ orden: 1, herramientaId: "penpot", accion: "test" }],
      };
      const v = validarReceta(invalida);
      expect(v.ok).toBe(false);
      if (!v.ok) expect(v.errores.some((e) => e.includes("no declarada"))).toBe(true);
    });

    it("detecta orden de pasos inválido", () => {
      const invalida: RecetaProduccion = {
        ...RECETAS_PRODUCCION_PAZ[0],
        id: "invalida",
        pasos: [{ orden: 2, herramientaId: "inkscape", accion: "test" }],
      };
      const v = validarReceta(invalida);
      expect(v.ok).toBe(false);
      if (!v.ok) expect(v.errores.some((e) => e.includes("Orden de pasos"))).toBe(true);
    });
  });

  describe("todasValidadas", () => {
    it("devuelve las tres recetas sin lanzar", () => {
      const r = todasValidadas();
      expect(r).toHaveLength(3);
    });
  });

  describe("estructura de las recetas específicas", () => {
    it("vectorial-citas-05 tiene 5 pasos con Inkscape y Penpot", () => {
      const r = recetaPorId("vectorial-citas-05")!;
      expect(r.pasos).toHaveLength(5);
      const inkscapePasos = r.pasos.filter((p) => p.herramientaId === "inkscape");
      const penpotPasos = r.pasos.filter((p) => p.herramientaId === "penpot");
      expect(inkscapePasos).toHaveLength(3);
      expect(penpotPasos).toHaveLength(2);
    });

    it("previsualizacion-3d-04 tiene 5 pasos con Blender y MaterialX", () => {
      const r = recetaPorId("previsualizacion-3d-04")!;
      expect(r.pasos).toHaveLength(5);
      const blenderPasos = r.pasos.filter((p) => p.herramientaId === "blender");
      const materialxPasos = r.pasos.filter((p) => p.herramientaId === "materialx");
      expect(blenderPasos).toHaveLength(4);
      expect(materialxPasos).toHaveLength(1);
    });

    it("montaje-abierto-08 tiene 5 pasos con Kdenlive, OpenTimelineIO y FFmpeg", () => {
      const r = recetaPorId("montaje-abierto-08")!;
      expect(r.pasos).toHaveLength(5);
      const kdenlivePasos = r.pasos.filter((p) => p.herramientaId === "kdenlive");
      const otioPasos = r.pasos.filter((p) => p.herramientaId === "opentimelineio");
      const ffmpegPasos = r.pasos.filter((p) => p.herramientaId === "ffmpeg");
      expect(kdenlivePasos).toHaveLength(3);
      expect(otioPasos).toHaveLength(1);
      expect(ffmpegPasos).toHaveLength(1);
    });
  });
});