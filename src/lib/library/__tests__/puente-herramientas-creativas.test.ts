import { describe, it, expect } from "vitest";
import {
  type SuperficieCreativaOS,
  type FormatoCreativo,
  HERRAMIENTAS_DISENO_ABIERTO,
  herramientasParaSuperficie,
  herramientasParaFormato,
} from "../puente-herramientas-creativas";

const BASE = [
  "audacity", "blender", "excalidraw", "ffmpeg", "hyperframes", "inkscape", "kdenlive",
  "krita", "natron", "olive", "opentimelineio", "penpot", "tldraw",
] as const;

interface Esperada {
  readonly id: string;
  readonly formatos: readonly FormatoCreativo[];
  readonly superficies: readonly SuperficieCreativaOS[];
}

// Arsenal 1205 (architecture/arsenal-audiovisual-1205.md §3).
const ARSENAL: readonly Esperada[] = [
  { id: "manim", formatos: ["video"], superficies: ["metagenesis", "protomolecula", "lienzo-universal"] },
  { id: "librosa", formatos: ["audio", "timeline"], superficies: ["protomolecula"] },
  { id: "pixelfx", formatos: ["raster", "video"], superficies: ["protomolecula"] },
  { id: "lemo-opuscar", formatos: ["video"], superficies: ["protomolecula"] },
  { id: "video-shotcraft", formatos: ["video", "timeline"], superficies: ["protomolecula"] },
  { id: "blender-mcp", formatos: ["3d"], superficies: ["protomolecula"] },
  { id: "react-three-rapier", formatos: ["3d"], superficies: ["lienzo-universal", "protomolecula"] },
  { id: "openscreen", formatos: ["video"], superficies: ["protomolecula"] },
  { id: "rvm", formatos: ["video"], superficies: ["protomolecula"] },
  { id: "ace-step", formatos: ["audio"], superficies: ["protomolecula"] },
];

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
    it("contiene las 13 base y las 10 del arsenal 1205, sin duplicados", () => {
      expect(HERRAMIENTAS_DISENO_ABIERTO).toHaveLength(BASE.length + ARSENAL.length);
      const ids = HERRAMIENTAS_DISENO_ABIERTO.map((h) => h.id);
      expect(new Set(ids).size).toBe(ids.length);
    });

    it.each(ARSENAL)("arsenal 1205: $id tiene sus formatos y superficies", (esperada) => {
      const h = HERRAMIENTAS_DISENO_ABIERTO.find((x) => x.id === esperada.id);
      expect(h).toBeDefined();
      for (const f of esperada.formatos) expect(h?.formatos).toContain(f);
      for (const s of esperada.superficies) expect(h?.superficies).toContain(s);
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
      expect(ids).toEqual([...BASE, ...ARSENAL.map((a) => a.id)].sort());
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

    it("protomolecula incluye todas las herramientas base y del arsenal", () => {
      const ids = herramientasParaSuperficie("protomolecula").map((h) => h.id);
      for (const id of BASE) expect(ids).toContain(id);
      for (const a of ARSENAL) expect(ids).toContain(a.id);
    });

    it("lienzo-universal incluye manim y react-three-rapier", () => {
      const ids = herramientasParaSuperficie("lienzo-universal").map((h) => h.id);
      expect(ids).toContain("manim");
      expect(ids).toContain("react-three-rapier");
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