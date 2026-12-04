import { describe, expect, it } from "vitest";
import {
  listarRecetas,
  obtenerReceta,
  recetasParaFormato,
  recetasParaSuperficie,
  type RecetaProduccion,
  type RecetaId,
} from "../recetas-produccion-paz";

const RECETAS_ESPERADAS: readonly RecetaId[] = [
  "diseno-vectorial-citas-05",
  "previsualizacion-3d-04",
  "montaje-abierto-08",
];

describe("recetas de producción creativa abierta", () => {
  it("expone exactamente las tres recetas definidas", () => {
    const recetas = listarRecetas();
    expect(recetas.length).toBe(3);
    expect(recetas.map((r) => r.id)).toEqual([...RECETAS_ESPERADAS]);
  });

  it.each(RECETAS_ESPERADAS)("obtenerReceta('%s') devuelve la receta completa", (id) => {
    const receta = obtenerReceta(id);
    expect(receta).toBeDefined();
    expect(receta?.id).toBe(id);
    expect(receta?.titulo.length).toBeGreaterThan(0);
    expect(receta?.proposito.length).toBeGreaterThan(0);
    expect(receta?.herramientas.length).toBeGreaterThan(0);
    expect(receta?.pasos.length).toBeGreaterThan(0);
    expect(receta?.formatosEntrada.length).toBeGreaterThan(0);
    expect(receta?.formatosSalida.length).toBeGreaterThan(0);
    expect(receta?.superficies.length).toBeGreaterThan(0);
  });

  it("obtenerReceta con id inexistente devuelve undefined", () => {
    expect(obtenerReceta("inexistente" as RecetaId)).toBeUndefined();
  });

  describe("receta: Diseño vectorial y citas 05", () => {
    const receta = obtenerReceta("diseno-vectorial-citas-05") as RecetaProduccion;

    it("usa Inkscape y Penpot como herramientas declaradas", () => {
      expect(receta.herramientas).toEqual(["inkscape", "penpot"]);
    });

    it("tiene tres pasos ordenados: Inkscape vector → Penpot vector → Penpot pizarra", () => {
      expect(receta.pasos).toHaveLength(3);
      expect(receta.pasos[0]).toMatchObject({ orden: 1, herramientaId: "inkscape", formato: "vector" });
      expect(receta.pasos[1]).toMatchObject({ orden: 2, herramientaId: "penpot", formato: "vector" });
      expect(receta.pasos[2]).toMatchObject({ orden: 3, herramientaId: "penpot", formato: "pizarra" });
    });

    it("acepta vector como entrada y produce vector y raster", () => {
      expect(receta.formatosEntrada).toEqual(["vector"]);
      expect(receta.formatosSalida).toContain("vector");
      expect(receta.formatosSalida).toContain("raster");
    });

    it("está disponible en protomolecula, lienzo-universal y pizarras", () => {
      expect(receta.superficies).toEqual(["protomolecula", "lienzo-universal", "pizarras"]);
    });
  });

  describe("receta: Previsualización 3D 04", () => {
    const receta = obtenerReceta("previsualizacion-3d-04") as RecetaProduccion;

    it("usa Blender y MaterialX como herramientas declaradas", () => {
      expect(receta.herramientas).toEqual(["blender", "materialx"]);
    });

    it("tiene tres pasos ordenados: Blender 3d → MaterialX 3d → Blender video", () => {
      expect(receta.pasos).toHaveLength(3);
      expect(receta.pasos[0]).toMatchObject({ orden: 1, herramientaId: "blender", formato: "3d" });
      expect(receta.pasos[1]).toMatchObject({ orden: 2, herramientaId: "materialx", formato: "3d" });
      expect(receta.pasos[2]).toMatchObject({ orden: 3, herramientaId: "blender", formato: "video" });
    });

    it("acepta 3d como entrada y produce 3d y video", () => {
      expect(receta.formatosEntrada).toEqual(["3d"]);
      expect(receta.formatosSalida).toEqual(["3d", "video"]);
    });

    it("está disponible en protomolecula y lienzo-universal", () => {
      expect(receta.superficies).toEqual(["protomolecula", "lienzo-universal"]);
    });
  });

  describe("receta: Montaje abierto 08", () => {
    const receta = obtenerReceta("montaje-abierto-08") as RecetaProduccion;

    it("usa Kdenlive, OpenTimelineIO y FFmpeg como herramientas declaradas", () => {
      expect(receta.herramientas).toEqual(["kdenlive", "opentimelineio", "ffmpeg"]);
    });

    it("tiene cuatro pasos ordenados: Kdenlive video → OpenTimelineIO timeline → FFmpeg video → FFmpeg color-lut", () => {
      expect(receta.pasos).toHaveLength(4);
      expect(receta.pasos[0]).toMatchObject({ orden: 1, herramientaId: "kdenlive", formato: "video" });
      expect(receta.pasos[1]).toMatchObject({ orden: 2, herramientaId: "opentimelineio", formato: "timeline" });
      expect(receta.pasos[2]).toMatchObject({ orden: 3, herramientaId: "ffmpeg", formato: "video" });
      expect(receta.pasos[3]).toMatchObject({ orden: 4, herramientaId: "ffmpeg", formato: "color-lut" });
    });

    it("acepta video y timeline como entrada y produce video, audio y color-lut", () => {
      expect(receta.formatosEntrada).toEqual(["video", "timeline"]);
      expect(receta.formatosSalida).toEqual(["video", "audio", "color-lut"]);
    });

    it("está disponible en protomolecula y lienzo-universal", () => {
      expect(receta.superficies).toEqual(["protomolecula", "lienzo-universal"]);
    });
  });

  describe("consultas por superficie y formato", () => {
    it("recetasParaSuperficie('protomolecula') devuelve las tres recetas", () => {
      const recetas = recetasParaSuperficie("protomolecula");
      expect(recetas.length).toBe(3);
    });

    it("recetasParaSuperficie('pizarras') devuelve solo la receta de diseño vectorial", () => {
      const recetas = recetasParaSuperficie("pizarras");
      expect(recetas.length).toBe(1);
      expect(recetas[0].id).toBe("diseno-vectorial-citas-05");
    });

    it("recetasParaSuperficie('genesis') devuelve array vacío", () => {
      const recetas = recetasParaSuperficie("genesis");
      expect(recetas.length).toBe(0);
    });

    it("recetasParaFormato('vector') devuelve la receta de diseño vectorial", () => {
      const recetas = recetasParaFormato("vector");
      expect(recetas.length).toBe(1);
      expect(recetas[0].id).toBe("diseno-vectorial-citas-05");
    });

    it("recetasParaFormato('3d') devuelve la receta de previsualización 3D", () => {
      const recetas = recetasParaFormato("3d");
      expect(recetas.length).toBe(1);
      expect(recetas[0].id).toBe("previsualizacion-3d-04");
    });

    it("recetasParaFormato('video') devuelve previsualización 3D y montaje abierto", () => {
      const recetas = recetasParaFormato("video");
      expect(recetas.length).toBe(2);
      expect(recetas.map((r) => r.id).sort()).toEqual(["montaje-abierto-08", "previsualizacion-3d-04"]);
    });

    it("recetasParaFormato('timeline') devuelve la receta de montaje abierto", () => {
      const recetas = recetasParaFormato("timeline");
      expect(recetas.length).toBe(1);
      expect(recetas[0].id).toBe("montaje-abierto-08");
    });

    it("recetasParaFormato('color-lut') devuelve la receta de montaje abierto", () => {
      const recetas = recetasParaFormato("color-lut");
      expect(recetas.length).toBe(1);
      expect(recetas[0].id).toBe("montaje-abierto-08");
    });
  });

  describe("estructura y pureza del módulo", () => {
    it("no contiene nombres personales en ningún texto exportado", () => {
      const todas = listarRecetas();
      const texto = JSON.stringify(todas);
      expect(texto.toLowerCase()).not.toContain("alex");
      expect(texto.toLowerCase()).not.toContain("maggasukha");
      expect(texto.toLowerCase()).not.toContain("bordón");
      expect(texto.toLowerCase()).not.toContain("garrigós");
    });

    it("los pasos tienen orden secuencial sin saltos", () => {
      for (const receta of listarRecetas()) {
        for (let i = 0; i < receta.pasos.length; i++) {
          expect(receta.pasos[i].orden).toBe(i + 1);
        }
      }
    });

    it("cada herramienta declarada aparece en al menos un paso", () => {
      for (const receta of listarRecetas()) {
        const herramientasEnPasos = new Set(receta.pasos.map((p) => p.herramientaId));
        for (const h of receta.herramientas) {
          expect(herramientasEnPasos.has(h), `herramienta ${h} no usada en pasos de ${receta.id}`).toBe(true);
        }
      }
    });
  });
});