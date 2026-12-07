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
    it("contiene exactamente 23 herramientas (13 base + 10 arsenal 1205)", () => {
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
        "rvm",
        "tldraw",
        "video-shotcraft",
      ]);
    });
  });

  describe("herramientasParaSuperficie", () => {
    it("devuelve array vacío para superficie inexistente", () => {
      // @ts-expect-error testing invalid input
      expect(herramientasParaSuperficie("inexistente")).toEqual([]);
    });

    it("metagenesis incluye herramientas de arquitectura y governance + arsenal 1205", () => {
      const res = herramientasParaSuperficie("metagenesis");
      const ids = res.map((h) => h.id).sort();
      expect(ids).toContain("blender");
      expect(ids).toContain("opentimelineio");
      expect(ids).toContain("manim");
      expect(ids).toContain("librosa");
      expect(ids).toContain("pixelfx");
      expect(ids).toContain("lemo-opuscar");
      expect(ids).toContain("video-shotcraft");
      expect(ids).toContain("blender-mcp");
      expect(ids).toContain("openscreen");
      expect(ids).toContain("rvm");
      expect(ids).toContain("ace-step");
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

    it("protomolecula incluye todas las herramientas del catálogo (23 total)", () => {
      const res = herramientasParaSuperficie("protomolecula");
      expect(res).toHaveLength(23);
    });

    it("lienzo-universal incluye herramientas de publicación y diseño + arsenal 1205", () => {
      const res = herramientasParaSuperficie("lienzo-universal");
      const ids = res.map((h) => h.id).sort();
      expect(ids).toContain("penpot");
      expect(ids).toContain("hyperframes");
      expect(ids).toContain("manim");
      expect(ids).toContain("librosa");
      expect(ids).toContain("pixelfx");
      expect(ids).toContain("lemo-opuscar");
      expect(ids).toContain("video-shotcraft");
      expect(ids).toContain("blender-mcp");
      expect(ids).toContain("react-three-rapier");
      expect(ids).toContain("openscreen");
      expect(ids).toContain("rvm");
      expect(ids).toContain("ace-step");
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

    it("raster incluye Krita y pixelfx (arsenal 1205)", () => {
      const res = herramientasParaFormato("raster");
      const ids = res.map((h) => h.id).sort();
      expect(ids).toContain("krita");
      expect(ids).toContain("pixelfx");
    });

    it("3d incluye Blender, Blender MCP, React Three Rapier (arsenal 1205)", () => {
      const res = herramientasParaFormato("3d");
      const ids = res.map((h) => h.id).sort();
      expect(ids).toContain("blender");
      expect(ids).toContain("blender-mcp");
      expect(ids).toContain("react-three-rapier");
    });

    it("video incluye Kdenlive, Olive, Natron, HyperFrames, FFmpeg + arsenal 1205", () => {
      const res = herramientasParaFormato("video");
      const ids = res.map((h) => h.id).sort();
      expect(ids).toContain("kdenlive");
      expect(ids).toContain("olive");
      expect(ids).toContain("natron");
      expect(ids).toContain("hyperframes");
      expect(ids).toContain("ffmpeg");
      expect(ids).toContain("manim");
      expect(ids).toContain("pixelfx");
      expect(ids).toContain("lemo-opuscar");
      expect(ids).toContain("video-shotcraft");
      expect(ids).toContain("openscreen");
      expect(ids).toContain("rvm");
    });

    it("timeline incluye OpenTimelineIO, Kdenlive, HyperFrames + arsenal 1205", () => {
      const res = herramientasParaFormato("timeline");
      const ids = res.map((h) => h.id).sort();
      expect(ids).toContain("opentimelineio");
      expect(ids).toContain("kdenlive");
      expect(ids).toContain("hyperframes");
      expect(ids).toContain("librosa");
      expect(ids).toContain("video-shotcraft");
    });

    it("audio incluye Audacity, FFmpeg + arsenal 1205", () => {
      const res = herramientasParaFormato("audio");
      const ids = res.map((h) => h.id).sort();
      expect(ids).toContain("audacity");
      expect(ids).toContain("ffmpeg");
      expect(ids).toContain("librosa");
      expect(ids).toContain("ace-step");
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