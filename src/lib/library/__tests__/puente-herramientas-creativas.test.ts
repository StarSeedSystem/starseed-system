import { describe, it, expect } from "vitest";
import {
  type SuperficieCreativaOS,
  type FormatoCreativo,
  HERRAMIENTAS_DISENO_ABIERTO,
  herramientasParaSuperficie,
  herramientasParaFormato,
} from "../puente-herramientas-creativas";

describe("puente-herramientas-creativas", () => {
  describe("tipos", () => {
    it("SuperficieCreativaOS acepta los seis valores esperados", () => {
      const superficies: SuperficieCreativaOS[] = [
        "metagenesis",
        "genesis",
        "poligenesis",
        "protomolecula",
        "lienzo-universal",
        "pizarras",
      ];
      expect(superficies).toHaveLength(6);
    });

    it("FormatoCreativo acepta los ocho valores esperados", () => {
      const formatos: FormatoCreativo[] = [
        "vector",
        "raster",
        "3d",
        "video",
        "timeline",
        "audio",
        "pizarra",
        "color-lut",
      ];
      expect(formatos).toHaveLength(8);
    });
  });

  describe("HERRAMIENTAS_DISENO_ABIERTO", () => {
    it("contiene exactamente 23 herramientas", () => {
      expect(HERRAMIENTAS_DISENO_ABIERTO).toHaveLength(23);
    });

    it("cada herramienta tiene id, nombre, formatos y superficies", () => {
      for (const h of HERRAMIENTAS_DISENO_ABIERTO) {
        expect(h.id).toBeTypeOf("string");
        expect(h.nombre).toBeTypeOf("string");
        expect(Array.isArray(h.formatos)).toBe(true);
        expect(h.formatos.length).toBeGreaterThan(0);
        expect(Array.isArray(h.superficies)).toBe(true);
        expect(h.superficies.length).toBeGreaterThan(0);
      }
    });

    it("los IDs coinciden con catalogo-herramientas.ts y packages.ts", () => {
      const ids = HERRAMIENTAS_DISENO_ABIERTO.map((h) => h.id).sort();
      expect(ids).toEqual([
        "ace-step",
        "audacity",
        "blender",
        "blender-mcp",
        "excalidraw",
        "ffmpeg",
        "hyperframes",
        "inkscape",
        "kdenlive",
        "krita",
        "lemo-opuscar",
        "librosa",
        "manim",
        "natron",
        "olive",
        "openscreen",
        "opentimelineio",
        "penpot",
        "pixelfx",
        "react-three-rapier",
        "robust-video-matting",
        "tldraw",
        "video-shotcraft",
      ]);
    });

    it("no hay IDs duplicados", () => {
      const ids = HERRAMIENTAS_DISENO_ABIERTO.map((h) => h.id);
      expect(new Set(ids).size).toBe(ids.length);
    });
  });

  describe("arsenal audiovisual 1205", () => {
    /** Fichas `lib-*` de repos-1205.ts: el id del puente es el de la ficha sin el prefijo `lib-`. */
    const ARSENAL = [
      "manim",
      "librosa",
      "pixelfx",
      "lemo-opuscar",
      "video-shotcraft",
      "blender-mcp",
      "react-three-rapier",
      "openscreen",
      "robust-video-matting",
      "ace-step",
    ];

    it("cada herramienta activable del arsenal está en el puente", () => {
      for (const id of ARSENAL) {
        expect(HERRAMIENTAS_DISENO_ABIERTO.some((h) => h.id === id), id).toBe(true);
      }
    });

    it("cada herramienta aparece en 'protomolecula' o 'lienzo-universal'", () => {
      const proto = herramientasParaSuperficie("protomolecula").map((h) => h.id);
      const lienzo = herramientasParaSuperficie("lienzo-universal").map((h) => h.id);
      for (const id of ARSENAL) {
        expect(proto.includes(id) || lienzo.includes(id), id).toBe(true);
      }
    });

    it("respeta las superficies concretas de manim y react-three-rapier", () => {
      const meta = herramientasParaSuperficie("metagenesis").map((h) => h.id);
      const proto = herramientasParaSuperficie("protomolecula").map((h) => h.id);
      const lienzo = herramientasParaSuperficie("lienzo-universal").map((h) => h.id);
      expect(meta).toContain("manim");
      expect(proto).toContain("manim");
      expect(lienzo).toContain("manim");
      expect(proto).toContain("react-three-rapier");
      expect(lienzo).toContain("react-three-rapier");
    });

    it("declara los formatos del arsenal", () => {
      const porFormato = (f: FormatoCreativo) => herramientasParaFormato(f).map((h) => h.id);
      expect(porFormato("audio")).toEqual(expect.arrayContaining(["librosa", "ace-step"]));
      expect(porFormato("timeline")).toEqual(expect.arrayContaining(["librosa", "video-shotcraft"]));
      expect(porFormato("raster")).toEqual(expect.arrayContaining(["pixelfx"]));
      expect(porFormato("3d")).toEqual(expect.arrayContaining(["blender-mcp", "react-three-rapier"]));
      expect(porFormato("video")).toEqual(
        expect.arrayContaining(["manim", "pixelfx", "lemo-opuscar", "video-shotcraft", "openscreen", "robust-video-matting"]),
      );
    });
  });

  describe("herramientasParaSuperficie", () => {
    it("devuelve array vacío para superficie inexistente", () => {
      // @ts-expect-error testing invalid input
      expect(herramientasParaSuperficie("inexistente")).toEqual([]);
    });

    it("metagenesis incluye herramientas de arquitectura y governance", () => {
      const res = herramientasParaSuperficie("metagenesis");
      const ids = res.map((h) => h.id).sort();
      expect(ids).toContain("blender");
      expect(ids).toContain("opentimelineio");
    });

    it("genesis incluye herramientas de diseño y pizarras", () => {
      const res = herramientasParaSuperficie("genesis");
      const ids = res.map((h) => h.id).sort();
      expect(ids).toContain("penpot");
      expect(ids).toContain("excalidraw");
      expect(ids).toContain("tldraw");
    });

    it("poligenesis incluye herramientas colaborativas", () => {
      const res = herramientasParaSuperficie("poligenesis");
      const ids = res.map((h) => h.id).sort();
      expect(ids).toContain("penpot");
      expect(ids).toContain("excalidraw");
    });

    it("protomolecula incluye todas las herramientas del catálogo", () => {
      const res = herramientasParaSuperficie("protomolecula");
      expect(res).toHaveLength(23);
    });

    it("lienzo-universal incluye herramientas de publicación y diseño", () => {
      const res = herramientasParaSuperficie("lienzo-universal");
      const ids = res.map((h) => h.id).sort();
      expect(ids).toContain("penpot");
      expect(ids).toContain("hyperframes");
    });

    it("pizarras incluye herramientas de dibujo y diagramas", () => {
      const res = herramientasParaSuperficie("pizarras");
      const ids = res.map((h) => h.id).sort();
      expect(ids).toContain("excalidraw");
      expect(ids).toContain("tldraw");
      expect(ids).toContain("penpot");
    });
  });

  describe("herramientasParaFormato", () => {
    it("devuelve array vacío para formato inexistente", () => {
      // @ts-expect-error testing invalid input
      expect(herramientasParaFormato("inexistente")).toEqual([]);
    });

    it("vector incluye Inkscape y Penpot", () => {
      const res = herramientasParaFormato("vector");
      const ids = res.map((h) => h.id).sort();
      expect(ids).toContain("inkscape");
      expect(ids).toContain("penpot");
    });

    it("raster incluye Krita", () => {
      const res = herramientasParaFormato("raster");
      const ids = res.map((h) => h.id);
      expect(ids).toContain("krita");
    });

    it("3d incluye Blender", () => {
      const res = herramientasParaFormato("3d");
      const ids = res.map((h) => h.id);
      expect(ids).toContain("blender");
    });

    it("video incluye Kdenlive, Olive, Natron, HyperFrames, FFmpeg", () => {
      const res = herramientasParaFormato("video");
      const ids = res.map((h) => h.id).sort();
      expect(ids).toContain("kdenlive");
      expect(ids).toContain("olive");
      expect(ids).toContain("natron");
      expect(ids).toContain("hyperframes");
      expect(ids).toContain("ffmpeg");
    });

    it("timeline incluye OpenTimelineIO, Kdenlive, HyperFrames", () => {
      const res = herramientasParaFormato("timeline");
      const ids = res.map((h) => h.id).sort();
      expect(ids).toContain("opentimelineio");
      expect(ids).toContain("kdenlive");
      expect(ids).toContain("hyperframes");
    });

    it("audio incluye Audacity, FFmpeg", () => {
      const res = herramientasParaFormato("audio");
      const ids = res.map((h) => h.id).sort();
      expect(ids).toContain("audacity");
      expect(ids).toContain("ffmpeg");
    });

    it("pizarra incluye Excalidraw, tldraw, Penpot", () => {
      const res = herramientasParaFormato("pizarra");
      const ids = res.map((h) => h.id).sort();
      expect(ids).toContain("excalidraw");
      expect(ids).toContain("tldraw");
      expect(ids).toContain("penpot");
    });

    it("color-lut incluye FFmpeg", () => {
      const res = herramientasParaFormato("color-lut");
      const ids = res.map((h) => h.id);
      expect(ids).toContain("ffmpeg");
    });
  });
});