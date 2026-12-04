import { describe, it, expect } from "vitest";
import {
  type EtapaProduccion,
  ETAPAS_PRODUCCION,
  formatosParaEtapa,
  herramientasRelevantesParaEtapa,
  enlaceBiblioteca,
  carpetaProduccion,
} from "../etapas-herramientas";
import type { FormatoCreativo } from "../puente-herramientas-creativas";

describe("etapas-herramientas", () => {
  describe("ETAPAS_PRODUCCION", () => {
    it("contiene exactamente las 6 etapas esperadas", () => {
      expect(ETAPAS_PRODUCCION).toHaveLength(6);
      expect(ETAPAS_PRODUCCION).toEqual([
        "04 Bocetos",
        "05 Referencias",
        "06 Assets",
        "07 Higgsfield",
        "08 Montaje",
        "09 Difusión",
      ]);
    });
  });

  describe("formatosParaEtapa", () => {
    it("devuelve formatos correctos para 04 Bocetos", () => {
      const res = formatosParaEtapa("04 Bocetos");
      expect(res).toContain("3d");
      expect(res).toContain("vector");
      expect(res).toContain("raster");
    });

    it("devuelve formatos correctos para 05 Referencias", () => {
      const res = formatosParaEtapa("05 Referencias");
      expect(res).toContain("vector");
      expect(res).toContain("raster");
    });

    it("devuelve formatos correctos para 06 Assets", () => {
      const res = formatosParaEtapa("06 Assets");
      expect(res).toContain("raster");
      expect(res).toContain("3d");
      expect(res).toContain("audio");
      expect(res).toContain("vector");
    });

    it("devuelve formatos correctos para 07 Higgsfield", () => {
      const res = formatosParaEtapa("07 Higgsfield");
      expect(res).toContain("video");
      expect(res).toContain("3d");
    });

    it("devuelve formatos correctos para 08 Montaje", () => {
      const res = formatosParaEtapa("08 Montaje");
      expect(res).toContain("video");
      expect(res).toContain("timeline");
    });

    it("devuelve formatos correctos para 09 Difusión", () => {
      const res = formatosParaEtapa("09 Difusión");
      expect(res).toContain("video");
      expect(res).toContain("audio");
      expect(res).toContain("color-lut");
    });

    it("devuelve array vacío para etapa inexistente", () => {
      // @ts-expect-error testing invalid input
      expect(formatosParaEtapa("inexistente")).toEqual([]);
    });
  });

  describe("herramientasRelevantesParaEtapa", () => {
    const herramientasMock = [
      { id: "blender", formatos: ["3d", "video"] as const },
      { id: "inkscape", formatos: ["vector"] as const },
      { id: "krita", formatos: ["raster"] as const },
      { id: "kdenlive", formatos: ["video", "timeline"] as const },
      { id: "audacity", formatos: ["audio"] as const },
      { id: "ffmpeg", formatos: ["video", "audio", "color-lut"] as const },
    ];

    it("filtra herramientas por formatos de la etapa", () => {
      const res = herramientasRelevantesParaEtapa("04 Bocetos", herramientasMock);
      const ids = res.map((h) => h.id).sort();
      expect(ids).toContain("blender");
      expect(ids).toContain("inkscape");
      expect(ids).toContain("krita");
      expect(ids).not.toContain("kdenlive");
      expect(ids).not.toContain("audacity");
    });

    it("08 Montaje incluye herramientas de video y timeline", () => {
      const res = herramientasRelevantesParaEtapa("08 Montaje", herramientasMock);
      const ids = res.map((h) => h.id).sort();
      expect(ids).toContain("blender");
      expect(ids).toContain("kdenlive");
      expect(ids).toContain("ffmpeg");
    });

    it("09 Difusión incluye herramientas de video, audio y color-lut", () => {
      const res = herramientasRelevantesParaEtapa("09 Difusión", herramientasMock);
      const ids = res.map((h) => h.id).sort();
      expect(ids).toContain("blender");
      expect(ids).toContain("kdenlive");
      expect(ids).toContain("audacity");
      expect(ids).toContain("ffmpeg");
    });
  });

  describe("enlaceBiblioteca", () => {
    it("genera URL correcta para la biblioteca", () => {
      expect(enlaceBiblioteca("blender")).toBe("/library?q=blender");
      expect(enlaceBiblioteca("inkscape")).toBe("/library?q=inkscape");
    });

    it("codifica caracteres especiales", () => {
      expect(enlaceBiblioteca("open timeline io")).toBe("/library?q=open%20timeline%20io");
    });
  });

  describe("carpetaProduccion", () => {
    it("mapea cada etapa a su carpeta de producción", () => {
      expect(carpetaProduccion("04 Bocetos")).toBe("04 Bocetos Blender");
      expect(carpetaProduccion("05 Referencias")).toBe("05 Referencias");
      expect(carpetaProduccion("06 Assets")).toBe("06 Assets");
      expect(carpetaProduccion("07 Higgsfield")).toBe("07 Higgsfield");
      expect(carpetaProduccion("08 Montaje")).toBe("08 Montaje y finales");
      expect(carpetaProduccion("09 Difusión")).toBe("09 Publicación y difusión");
    });
  });
});
