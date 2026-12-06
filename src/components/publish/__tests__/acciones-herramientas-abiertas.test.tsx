import { describe, it, expect } from "vitest";
import {
  accionesHerramientasLienzoUniversal,
  herramientasDelLienzoUniversal,
  ENLACE_BIBLIOTECA_PRODUCCION,
  ENLACE_EDITOR_2D,
} from "../acciones-herramientas-abiertas";

describe("acciones-herramientas-abiertas · Lienzo Universal", () => {
  describe("herramientasDelLienzoUniversal", () => {
    it("incluye las cuatro herramientas pedidas para el lienzo", () => {
      const ids = herramientasDelLienzoUniversal().map((h) => h.id).sort();
      expect(ids).toEqual(["hyperframes", "inkscape", "kdenlive", "krita"]);
    });

    it("no repite ninguna herramienta", () => {
      const ids = herramientasDelLienzoUniversal().map((h) => h.id);
      expect(new Set(ids).size).toBe(ids.length);
    });

    it("Inkscape trae formato vector (SVG)", () => {
      const inkscape = herramientasDelLienzoUniversal().find((h) => h.id === "inkscape");
      expect(inkscape?.formatos).toContain("vector");
    });

    it("Krita trae formato raster", () => {
      const krita = herramientasDelLienzoUniversal().find((h) => h.id === "krita");
      expect(krita?.formatos).toContain("raster");
    });

    it("HyperFrames y Kdenlive traen vídeo y línea de tiempo", () => {
      const herramientas = herramientasDelLienzoUniversal();
      const hyper = herramientas.find((h) => h.id === "hyperframes");
      const kden = herramientas.find((h) => h.id === "kdenlive");
      expect(hyper?.formatos).toContain("video");
      expect(hyper?.formatos).toContain("timeline");
      expect(kden?.formatos).toContain("video");
      expect(kden?.formatos).toContain("timeline");
    });
  });

  describe("accionesHerramientasLienzoUniversal", () => {
    it("devuelve una acción por herramienta, con URL https y nombre", () => {
      const acciones = accionesHerramientasLienzoUniversal();
      expect(acciones).toHaveLength(4);
      for (const a of acciones) {
        expect(a.url.startsWith("https://")).toBe(true);
        expect(a.nombre.length).toBeGreaterThan(0);
      }
    });

    it("apunta a los sitios oficiales de Inkscape y Krita", () => {
      const porId = new Map(accionesHerramientasLienzoUniversal().map((a) => [a.id, a]));
      expect(porId.get("inkscape")?.url).toBe("https://inkscape.org");
      expect(porId.get("krita")?.url).toBe("https://krita.org");
    });
  });

  describe("enlaces internos del OS", () => {
    it("la Biblioteca abre Producción StarSeed", () => {
      expect(ENLACE_BIBLIOTECA_PRODUCCION).toBe("/library?tab=personal&capa=produccion-starseed");
    });

    it("el editor 2D vive en el Estudio", () => {
      expect(ENLACE_EDITOR_2D.startsWith("/estudio")).toBe(true);
    });
  });
});
