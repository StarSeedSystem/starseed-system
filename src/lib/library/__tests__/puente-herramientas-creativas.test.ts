import { describe, it, expect } from "vitest";
import { HERRAMIENTAS_DISENO_ABIERTO, herramientasParaSuperficie } from "../puente-herramientas-creativas";

describe("puente-herramientas-creativas — arsenal 1205", () => {
  const idsEsperados = [
    "lib-lemo-opuscar",
    "lib-manim",
    "lib-pixelfx",
    "lib-librosa",
    "lib-video-shotcraft",
    "lib-blender-mcp",
    "lib-react-three-rapier",
    "lib-openscreen",
    "lib-robust-video-matting",
    "lib-ace-step",
  ];

  it("todas las herramientas del arsenal 1205 activables están en HERRAMIENTAS_DISENO_ABIERTO", () => {
    const ids = HERRAMIENTAS_DISENO_ABIERTO.map((h) => h.id);
    for (const id of idsEsperados) {
      expect(ids).toContain(id);
    }
  });

  it("herramientasParaSuperficie('protomolecula') incluye las del arsenal asignadas a protomolecula", () => {
    const protomolecula = herramientasParaSuperficie("protomolecula");
    const ids = protomolecula.map((h) => h.id);
    // Estas herramientas del arsenal tienen 'protomolecula' en sus superficies
    expect(ids).toContain("lib-lemo-opuscar");
    expect(ids).toContain("lib-manim");
    expect(ids).toContain("lib-pixelfx");
    expect(ids).toContain("lib-blender-mcp");
    expect(ids).toContain("lib-react-three-rapier");
    expect(ids).toContain("lib-openscreen");
    expect(ids).toContain("lib-robust-video-matting");
  });

  it("herramientasParaSuperficie('lienzo-universal') incluye las del arsenal asignadas a lienzo-universal", () => {
    const lienzo = herramientasParaSuperficie("lienzo-universal");
    const ids = lienzo.map((h) => h.id);
    expect(ids).toContain("lib-lemo-opuscar");
    expect(ids).toContain("lib-manim");
    expect(ids).toContain("lib-pixelfx");
    expect(ids).toContain("lib-blender-mcp");
    expect(ids).toContain("lib-react-three-rapier");
    expect(ids).toContain("lib-openscreen");
    expect(ids).toContain("lib-robust-video-matting");
  });

  it("no hay IDs duplicados en HERRAMIENTAS_DISENO_ABIERTO", () => {
    const ids = HERRAMIENTAS_DISENO_ABIERTO.map((h) => h.id);
    const unicos = new Set(ids);
    expect(unicos.size).toBe(ids.length);
  });

  it("cada herramienta del arsenal tiene formatos y superficies correctos", () => {
    const byId = Object.fromEntries(HERRAMIENTAS_DISENO_ABIERTO.map((h) => [h.id, h]));

    expect(byId["lib-manim"].formatos).toContain("video");
    expect(byId["lib-manim"].superficies).toContain("protomolecula");
    expect(byId["lib-manim"].superficies).toContain("lienzo-universal");

    expect(byId["lib-librosa"].formatos).toContain("audio");
    expect(byId["lib-librosa"].formatos).toContain("timeline");

    expect(byId["lib-pixelfx"].formatos).toContain("raster");
    expect(byId["lib-pixelfx"].formatos).toContain("video");

    expect(byId["lib-lemo-opuscar"].formatos).toContain("video");

    expect(byId["lib-video-shotcraft"].formatos).toContain("video");
    expect(byId["lib-video-shotcraft"].formatos).toContain("timeline");

    expect(byId["lib-blender-mcp"].formatos).toContain("3d");

    expect(byId["lib-react-three-rapier"].formatos).toContain("3d");
    expect(byId["lib-react-three-rapier"].superficies).toContain("protomolecula");
    expect(byId["lib-react-three-rapier"].superficies).toContain("lienzo-universal");

    expect(byId["lib-openscreen"].formatos).toContain("video");

    expect(byId["lib-robust-video-matting"].formatos).toContain("video");

    expect(byId["lib-ace-step"].formatos).toContain("audio");
  });
});