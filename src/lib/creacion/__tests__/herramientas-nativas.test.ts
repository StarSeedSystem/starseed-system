import { describe, it, expect } from "vitest";
import {
  type AreaCentroCreacion,
  type ModoAperturaNativa,
  HERRAMIENTAS_NATIVAS,
  herramientasPorArea,
  herramientasPorModoApertura,
  buscarHerramientaNativa,
  estaInstalada,
  registrarAjustePersona,
  obtenerAjustePersona,
} from "../herramientas-nativas";

describe("herramientas-nativas", () => {
  describe("tipos", () => {
    it("AreaCentroCreacion acepta las seis áreas esperadas", () => {
      const areas: AreaCentroCreacion[] = [
        "diseno",
        "foto",
        "video",
        "audio",
        "3d",
        "pizarras",
      ];
      expect(areas).toHaveLength(6);
    });

    it("ModoAperturaNativa acepta los tres modos esperados", () => {
      const modos: ModoAperturaNativa[] = [
        "web-incrustada",
        "lanzador-nativo",
        "cli-servidor",
      ];
      expect(modos).toHaveLength(3);
    });
  });

  describe("HERRAMIENTAS_NATIVAS", () => {
    it("contiene exactamente 14 herramientas del catálogo (incluye Wan2.2)", () => {
      expect(HERRAMIENTAS_NATIVAS).toHaveLength(14);
    });

    it("cada herramienta tiene id, nombre, areas, modoApertura, instalada, fichaBiblioteca", () => {
      for (const h of HERRAMIENTAS_NATIVAS) {
        expect(h.id).toBeTypeOf("string");
        expect(h.nombre).toBeTypeOf("string");
        expect(Array.isArray(h.areas)).toBe(true);
        expect(h.areas.length).toBeGreaterThan(0);
        for (const a of h.areas) {
          expect(["diseno", "foto", "video", "audio", "3d", "pizarras"]).toContain(a);
        }
        expect(["web-incrustada", "lanzador-nativo", "cli-servidor"]).toContain(h.modoApertura);
        expect(h.instalada).toBeTypeOf("boolean");
        expect(h.fichaBiblioteca).toBeTypeOf("string");
      }
    });

    it("los IDs coinciden con el catálogo de la Protomolécula y puente-herramientas-creativas", () => {
      const ids = HERRAMIENTAS_NATIVAS.map((h) => h.id).sort();
      expect(ids).toEqual([
        "audacity",
        "blender",
        "excalidraw",
        "ffmpeg",
        "hyperframes",
        "inkscape",
        "kdenlive",
        "krita",
        "natron",
        "olive",
        "opentimelineio",
        "penpot",
        "tldraw",
        "wan22",
      ]);
    });

    it("Wan2.2 es de video, modo cli-servidor", () => {
      const wan = HERRAMIENTAS_NATIVAS.find((h) => h.id === "wan22");
      expect(wan).toBeDefined();
      expect(wan!.areas).toContain("video");
      expect(wan!.modoApertura).toBe("cli-servidor");
      expect(wan!.fichaBiblioteca).toBe("wan22");
    });

    it("Inkscape es de diseño y se abre via web-incrustada", () => {
      const inkscape = HERRAMIENTAS_NATIVAS.find((h) => h.id === "inkscape");
      expect(inkscape).toBeDefined();
      expect(inkscape!.areas).toContain("diseno");
      expect(inkscape!.modoApertura).toBe("web-incrustada");
    });

    it("Penpot es de diseño y pizarras, modo web-incrustada", () => {
      const penpot = HERRAMIENTAS_NATIVAS.find((h) => h.id === "penpot");
      expect(penpot).toBeDefined();
      expect(penpot!.areas).toContain("diseno");
      expect(penpot!.areas).toContain("pizarras");
      expect(penpot!.modoApertura).toBe("web-incrustada");
    });

    it("Krita es de foto, modo lanzador-nativo", () => {
      const krita = HERRAMIENTAS_NATIVAS.find((h) => h.id === "krita");
      expect(krita).toBeDefined();
      expect(krita!.areas).toContain("foto");
      expect(krita!.modoApertura).toBe("lanzador-nativo");
    });

    it("Blender es de 3d y video, modo lanzador-nativo", () => {
      const blender = HERRAMIENTAS_NATIVAS.find((h) => h.id === "blender");
      expect(blender).toBeDefined();
      expect(blender!.areas).toContain("3d");
      expect(blender!.areas).toContain("video");
      expect(blender!.modoApertura).toBe("lanzador-nativo");
    });

    it("Kdenlive es de video, modo lanzador-nativo", () => {
      const kdenlive = HERRAMIENTAS_NATIVAS.find((h) => h.id === "kdenlive");
      expect(kdenlive).toBeDefined();
      expect(kdenlive!.areas).toContain("video");
      expect(kdenlive!.modoApertura).toBe("lanzador-nativo");
    });

    it("Olive es de video, modo lanzador-nativo", () => {
      const olive = HERRAMIENTAS_NATIVAS.find((h) => h.id === "olive");
      expect(olive).toBeDefined();
      expect(olive!.areas).toContain("video");
      expect(olive!.modoApertura).toBe("lanzador-nativo");
    });

    it("Natron es de video, modo lanzador-nativo", () => {
      const natron = HERRAMIENTAS_NATIVAS.find((h) => h.id === "natron");
      expect(natron).toBeDefined();
      expect(natron!.areas).toContain("video");
      expect(natron!.modoApertura).toBe("lanzador-nativo");
    });

    it("OpenTimelineIO es de video, modo cli-servidor", () => {
      const otio = HERRAMIENTAS_NATIVAS.find((h) => h.id === "opentimelineio");
      expect(otio).toBeDefined();
      expect(otio!.areas).toContain("video");
      expect(otio!.modoApertura).toBe("cli-servidor");
    });

    it("HyperFrames es de video, modo cli-servidor", () => {
      const hf = HERRAMIENTAS_NATIVAS.find((h) => h.id === "hyperframes");
      expect(hf).toBeDefined();
      expect(hf!.areas).toContain("video");
      expect(hf!.modoApertura).toBe("cli-servidor");
    });

    it("FFmpeg es de video y audio, modo cli-servidor", () => {
      const ffmpeg = HERRAMIENTAS_NATIVAS.find((h) => h.id === "ffmpeg");
      expect(ffmpeg).toBeDefined();
      expect(ffmpeg!.areas).toContain("video");
      expect(ffmpeg!.areas).toContain("audio");
      expect(ffmpeg!.modoApertura).toBe("cli-servidor");
    });

    it("Audacity es de audio, modo lanzador-nativo", () => {
      const audacity = HERRAMIENTAS_NATIVAS.find((h) => h.id === "audacity");
      expect(audacity).toBeDefined();
      expect(audacity!.areas).toContain("audio");
      expect(audacity!.modoApertura).toBe("lanzador-nativo");
    });

    it("tldraw es de pizarras, modo web-incrustada", () => {
      const tldraw = HERRAMIENTAS_NATIVAS.find((h) => h.id === "tldraw");
      expect(tldraw).toBeDefined();
      expect(tldraw!.areas).toContain("pizarras");
      expect(tldraw!.modoApertura).toBe("web-incrustada");
    });

    it("Excalidraw es de pizarras, modo web-incrustada", () => {
      const excalidraw = HERRAMIENTAS_NATIVAS.find((h) => h.id === "excalidraw");
      expect(excalidraw).toBeDefined();
      expect(excalidraw!.areas).toContain("pizarras");
      expect(excalidraw!.modoApertura).toBe("web-incrustada");
    });
  });

  describe("herramientasPorArea", () => {
    it("devuelve array vacío para área inexistente", () => {
      // @ts-expect-error testing invalid input
      expect(herramientasPorArea("inexistente")).toEqual([]);
    });

    it("diseno incluye Inkscape y Penpot", () => {
      const res = herramientasPorArea("diseno");
      const ids = res.map((h) => h.id).sort();
      expect(ids).toContain("inkscape");
      expect(ids).toContain("penpot");
    });

    it("foto incluye Krita", () => {
      const res = herramientasPorArea("foto");
      const ids = res.map((h) => h.id);
      expect(ids).toContain("krita");
    });

    it("video incluye Kdenlive, Olive, Natron, OpenTimelineIO, HyperFrames, FFmpeg, Wan2.2", () => {
      const res = herramientasPorArea("video");
      const ids = res.map((h) => h.id).sort();
      expect(ids).toContain("kdenlive");
      expect(ids).toContain("olive");
      expect(ids).toContain("natron");
      expect(ids).toContain("opentimelineio");
      expect(ids).toContain("hyperframes");
      expect(ids).toContain("ffmpeg");
      expect(ids).toContain("wan22");
    });

    it("audio incluye Audacity y FFmpeg", () => {
      const res = herramientasPorArea("audio");
      const ids = res.map((h) => h.id).sort();
      expect(ids).toContain("audacity");
      expect(ids).toContain("ffmpeg");
    });

    it("3d incluye Blender", () => {
      const res = herramientasPorArea("3d");
      const ids = res.map((h) => h.id);
      expect(ids).toContain("blender");
    });

    it("pizarras incluye Excalidraw, tldraw, Penpot", () => {
      const res = herramientasPorArea("pizarras");
      const ids = res.map((h) => h.id).sort();
      expect(ids).toContain("excalidraw");
      expect(ids).toContain("tldraw");
      expect(ids).toContain("penpot");
    });
  });

  describe("herramientasPorModoApertura", () => {
    it("devuelve array vacío para modo inexistente", () => {
      // @ts-expect-error testing invalid input
      expect(herramientasPorModoApertura("inexistente")).toEqual([]);
    });

    it("web-incrustada incluye Inkscape, Penpot, Excalidraw, tldraw", () => {
      const res = herramientasPorModoApertura("web-incrustada");
      const ids = res.map((h) => h.id).sort();
      expect(ids).toContain("inkscape");
      expect(ids).toContain("penpot");
      expect(ids).toContain("excalidraw");
      expect(ids).toContain("tldraw");
    });

    it("lanzador-nativo incluye Krita, Blender, Kdenlive, Olive, Natron, Audacity", () => {
      const res = herramientasPorModoApertura("lanzador-nativo");
      const ids = res.map((h) => h.id).sort();
      expect(ids).toContain("krita");
      expect(ids).toContain("blender");
      expect(ids).toContain("kdenlive");
      expect(ids).toContain("olive");
      expect(ids).toContain("natron");
      expect(ids).toContain("audacity");
    });

    it("cli-servidor incluye OpenTimelineIO, HyperFrames, FFmpeg, Wan2.2", () => {
      const res = herramientasPorModoApertura("cli-servidor");
      const ids = res.map((h) => h.id).sort();
      expect(ids).toContain("opentimelineio");
      expect(ids).toContain("hyperframes");
      expect(ids).toContain("ffmpeg");
      expect(ids).toContain("wan22");
    });
  });

  describe("buscarHerramientaNativa", () => {
    it("encuentra por id exacto", () => {
      const res = buscarHerramientaNativa("blender");
      expect(res).toBeDefined();
      expect(res!.id).toBe("blender");
    });

    it("encuentra Wan2.2 por id exacto", () => {
      const res = buscarHerramientaNativa("wan22");
      expect(res).toBeDefined();
      expect(res!.id).toBe("wan22");
    });

    it("encuentra por nombre parcial insensible a mayúsculas", () => {
      const res = buscarHerramientaNativa("kden");
      expect(res).toBeDefined();
      expect(res!.id).toBe("kdenlive");
    });

    it("encuentra Wan2.2 por nombre parcial", () => {
      const res = buscarHerramientaNativa("wan");
      expect(res).toBeDefined();
      expect(res!.id).toBe("wan22");
    });

    it("devuelve undefined si no existe", () => {
      const res = buscarHerramientaNativa("inexistente");
      expect(res).toBeUndefined();
    });
  });

  describe("estado de instalación y ajustes por persona", () => {
    it("estaInstalada devuelve false por defecto", () => {
      expect(estaInstalada("blender", "persona-1")).toBe(false);
    });

    it("registrarAjustePersona y obtenerAjustePersona funcionan", () => {
      registrarAjustePersona("blender", "persona-1", { rutaBinario: "/usr/bin/blender", args: [] });
      const ajuste = obtenerAjustePersona("blender", "persona-1");
      expect(ajuste).toEqual({ rutaBinario: "/usr/bin/blender", args: [] });
    });

    it("ajustes son independientes por persona", () => {
      registrarAjustePersona("blender", "persona-1", { rutaBinario: "/usr/bin/blender" });
      registrarAjustePersona("blender", "persona-2", { rutaBinario: "/opt/blender/blender" });
      expect(obtenerAjustePersona("blender", "persona-1")?.rutaBinario).toBe("/usr/bin/blender");
      expect(obtenerAjustePersona("blender", "persona-2")?.rutaBinario).toBe("/opt/blender/blender");
    });

    it("ajustes para Protomolécula, Astraura, agentes y bots", () => {
      registrarAjustePersona("blender", "protomolecula", { prioridad: "alta" });
      registrarAjustePersona("blender", "astraura", { autoRender: true });
      registrarAjustePersona("blender", "agente-1", { cola: "render-3d" });
      registrarAjustePersona("blender", "bot-render", { workers: 4 });
      expect(obtenerAjustePersona("blender", "protomolecula")?.prioridad).toBe("alta");
      expect(obtenerAjustePersona("blender", "astraura")?.autoRender).toBe(true);
      expect(obtenerAjustePersona("blender", "agente-1")?.cola).toBe("render-3d");
      expect(obtenerAjustePersona("blender", "bot-render")?.workers).toBe(4);
    });
  });
});