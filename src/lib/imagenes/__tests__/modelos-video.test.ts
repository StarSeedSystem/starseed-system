import { describe, it, expect } from "vitest";
import {
  MODELOS_VIDEO,
  type TipoModeloVideo,
  type MotorVideo,
  modeloVideoPorId,
  memoriaNecesariaVideo,
} from "../modelos";

describe("modelos-video", () => {
  describe("tipos", () => {
    it("TipoModeloVideo acepta los tipos esperados", () => {
      const tipos: TipoModeloVideo[] = ["t2v", "i2v", "ti2v", "animate", "s2v"];
      expect(tipos).toHaveLength(5);
    });

    it("MotorVideo acepta los motores esperados", () => {
      const motores: MotorVideo[] = ["comfyui", "diffusers"];
      expect(motores).toHaveLength(2);
    });
  });

  describe("MODELOS_VIDEO", () => {
    it("contiene al menos Wan2.2", () => {
      expect(MODELOS_VIDEO.length).toBeGreaterThanOrEqual(1);
    });

    it("cada modelo tiene todos los campos requeridos", () => {
      for (const m of MODELOS_VIDEO) {
        expect(m.id).toBeTypeOf("string");
        expect(m.nombre).toBeTypeOf("string");
        expect(["navegador", "entrada", "media", "alta"]).toContain(m.gama);
        expect(typeof m.vramGB).toBe("number");
        expect(typeof m.ramGB).toBe("number");
        expect(Array.isArray(m.motores)).toBe(true);
        expect(m.motores.length).toBeGreaterThan(0);
        for (const motor of m.motores) {
          expect(["comfyui", "diffusers"]).toContain(motor);
        }
        expect(m.licencia).toBeTypeOf("string");
        expect(["libre", "condicionado", "no-comercial"]).toContain(m.uso);
        expect(typeof m.gated).toBe("boolean");
        expect(typeof m.pasos).toBe("number");
        expect(typeof m.resolucion).toBe("number");
        expect(Array.isArray(m.capacidades)).toBe(true);
        expect(m.hf).toBeTypeOf("string");
        expect(m.tipo).toBeTypeOf("string");
        expect(["t2v", "i2v", "ti2v", "animate", "s2v"]).toContain(m.tipo);
      }
    });

    it("Wan2.2 TI2V 5B está presente", () => {
      const wan = MODELOS_VIDEO.find((m) => m.id === "wan22-ti2v-5b");
      expect(wan).toBeDefined();
      expect(wan!.nombre).toBe("Wan2.2 TI2V 5B");
      expect(wan!.gama).toBe("media");
      expect(wan!.vramGB).toBeLessThanOrEqual(12);
      expect(wan!.licencia).toBe("Apache-2.0");
      expect(wan!.uso).toBe("libre");
      expect(wan!.gated).toBe(false);
      expect(wan!.tipo).toBe("ti2v");
      expect(wan!.capacidades).toContain("texto-a-video");
      expect(wan!.capacidades).toContain("imagen-a-video");
    });

    it("Wan2.2 Animate 14B está presente", () => {
      const wan = MODELOS_VIDEO.find((m) => m.id === "wan22-animate-14b");
      expect(wan).toBeDefined();
      expect(wan!.nombre).toBe("Wan2.2 Animate 14B");
      expect(wan!.gama).toBe("alta");
      expect(wan!.tipo).toBe("animate");
      expect(wan!.capacidades).toContain("animacion-personajes");
    });

    it("Wan2.2 S2V 14B está presente", () => {
      const wan = MODELOS_VIDEO.find((m) => m.id === "wan22-s2v-14b");
      expect(wan).toBeDefined();
      expect(wan!.nombre).toBe("Wan2.2 S2V 14B");
      expect(wan!.gama).toBe("alta");
      expect(wan!.tipo).toBe("s2v");
      expect(wan!.capacidades).toContain("video-guiado-audio");
    });
  });

  describe("modeloVideoPorId", () => {
    it("encuentra Wan2.2 TI2V 5B por id", () => {
      const m = modeloVideoPorId("wan22-ti2v-5b");
      expect(m).toBeDefined();
      expect(m!.id).toBe("wan22-ti2v-5b");
    });

    it("devuelve undefined para id inexistente", () => {
      const m = modeloVideoPorId("inexistente");
      expect(m).toBeUndefined();
    });
  });

  describe("memoriaNecesariaVideo", () => {
    it("devuelve vramGB para gpu", () => {
      const m = MODELOS_VIDEO.find((x) => x.id === "wan22-ti2v-5b")!;
      expect(memoriaNecesariaVideo(m, "gpu")).toBe(m.vramGB);
    });

    it("devuelve ramGB para cpu", () => {
      const m = MODELOS_VIDEO.find((x) => x.id === "wan22-ti2v-5b")!;
      expect(memoriaNecesariaVideo(m, "cpu")).toBe(m.ramGB);
    });

    it("usa medida real si se proporciona", () => {
      const m = MODELOS_VIDEO.find((x) => x.id === "wan22-ti2v-5b")!;
      expect(memoriaNecesariaVideo(m, "gpu", 10)).toBe(10);
    });
  });
});