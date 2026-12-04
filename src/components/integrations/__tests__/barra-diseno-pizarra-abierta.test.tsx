import { describe, it, expect } from "vitest";
import { herramientasParaSuperficie, herramientasParaFormato, HERRAMIENTAS_DISENO_ABIERTO } from "@/lib/library/puente-herramientas-creativas";

describe("barra-diseno-pizarra-abierta - lógica de herramientas", () => {
  describe("herramientasParaSuperficie('pizarras')", () => {
    it("devuelve Penpot, tldraw y Excalidraw", () => {
      const res = herramientasParaSuperficie("pizarras");
      const ids = res.map((h) => h.id).sort();
      expect(ids).toEqual(["excalidraw", "penpot", "tldraw"]);
    });

    it("cada herramienta tiene formato pizarra", () => {
      const res = herramientasParaSuperficie("pizarras");
      for (const h of res) {
        expect(h.formatos).toContain("pizarra");
      }
    });
  });

  describe("herramientasParaFormato('vector') para Inkscape/SVG", () => {
    it("devuelve Inkscape y Penpot", () => {
      const res = herramientasParaFormato("vector");
      const ids = res.map((h) => h.id).sort();
      expect(ids).toEqual(["inkscape", "penpot"]);
    });

    it("Inkscape tiene formato vector", () => {
      const res = herramientasParaFormato("vector");
      const inkscape = res.find((h) => h.id === "inkscape");
      expect(inkscape).toBeDefined();
      expect(inkscape?.formatos).toContain("vector");
    });
  });

  describe("HERRAMIENTAS_DISENO_ABIERTO catálogo completo", () => {
    it("contiene las 4 herramientas objetivo: Penpot, Inkscape, tldraw, Excalidraw", () => {
      const ids = HERRAMIENTAS_DISENO_ABIERTO.map((h) => h.id);
      expect(ids).toContain("penpot");
      expect(ids).toContain("inkscape");
      expect(ids).toContain("tldraw");
      expect(ids).toContain("excalidraw");
    });

    it("Penpot soporta tanto vector como pizarra", () => {
      const penpot = HERRAMIENTAS_DISENO_ABIERTO.find((h) => h.id === "penpot");
      expect(penpot?.formatos).toContain("vector");
      expect(penpot?.formatos).toContain("pizarra");
    });
  });
});
