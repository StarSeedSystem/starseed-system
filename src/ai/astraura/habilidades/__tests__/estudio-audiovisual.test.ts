import { describe, it, expect } from "vitest";
import {
  HABILIDADES_ESTUDIO_AUDIVISUAL,
  obtenerHerramienta,
  estudioAudiovisual,
  comoCapacidadEstudioAudiovisual,
  ATRIBUCIONES_ESTUDIO_AUDIVISUAL,
} from "../estudio-audiovisual";

const INTENCIONES_PRUEBA = [
  { intencion: "unStoryboard para una película", esperadoId: "storyboard" },
  { intencion: "cortar un video al ritmo de la música", esperadoId: "librosa" },
  { intencion: "animación de un diagrama matemático", esperadoId: "manim" },
  { intencion: "generar una escena 3D con Blender", esperadoId: "blender-mcp" },
  { intencion: "efecto pixel animado", esperadoId: "pixelfx" },
  { intencion: "efectos de sonido sincronizados", esperadoId: "mmaudio" },
  { intencion: "música instrumental para video", esperadoId: "ace-step" },
  { intencion: "desglose de video de referencia HeyGen", esperadoId: "reverse-any-video" },
  { intencion: "estilo de cine cinematográfico con lemo-opuscar", esperadoId: "lemo-opuscar" },
  { intencion: "estilo de cine estilo neo-noir lemo", esperadoId: "lemo-opuscar" },
  { intencion: "físicas 3D en la web con rapier", esperadoId: "react-three-rapier" },
  { intencion: "demo de pantalla con openscreen", esperadoId: "openscreen" },
  { intencion: "recortar persona del fondo con rvm", esperadoId: "rvm-matting" },
  { intencion: "primer corte A-roll rough cut", esperadoId: "rough-cut" },
];

describe("estudio-audiovisual", () => {
  describe("HABILIDADES_ESTUDIO_AUDIVISUAL", () => {
    it("contiene las herramientas del arsenal", () => {
      expect(HABILIDADES_ESTUDIO_AUDIVISUAL.length).toBeGreaterThanOrEqual(15);
    });

    it("cada herramienta tiene los campos requeridos", () => {
      for (const h of HABILIDADES_ESTUDIO_AUDIVISUAL) {
        expect(h.id).toBeDefined();
        expect(h.nombre).toBeDefined();
      }
    });
  });

  describe("obtenerHerramienta", () => {
    it.each(INTENCIONES_PRUEBA)("asigna $esperadoId a intención: $intencion", ({ intencion, esperadoId }) => {
      const resultado = obtenerHerramienta(intencion);
      expect(resultado?.id).toBe(esperadoId);
    });
  });

  describe("estudioAudiovisual", () => {
    it("devuelve el resultado con herramienta, modo y restricción", () => {
      const storyboard = estudioAudiovisual("crear un storyboard");
      expect(storyboard).not.toBeNull();
      expect(storyboard!.herramienta.id).toBe("storyboard");
    });

    it("asigna restricción correcta por herramienta", () => {
      const storyboard = estudioAudiovisual("un storyboard");
      expect(storyboard?.restriccion).toBe("aprobacion");
    });

    it("asigna modo de invocación correcto", () => {
      const librosa = estudioAudiovisual("librosa ritmo");
      expect(librosa?.modoInvocion).toBe("scripts/arsenal/ritmo_librosa.py pista --fps 24");
    });

    it("asigna restricción previz a mmaudio", () => {
      const mmaudio = estudioAudiovisual("mmaudio efectos sonido");
      expect(mmaudio?.restriccion).toBe("previz");
    });
  });

  describe("comoCapacidadEstudioAudiovisual", () => {
    it("genera SkillCapability con los campos requeridos", () => {
      const lemo = HABILIDADES_ESTUDIO_AUDIVISUAL[0];
      const tarjeta = comoCapacidadEstudioAudiovisual(lemo, "tarjeta");
      expect(tarjeta.id).toBe(lemo.id);
      expect(tarjeta.label).toBe(lemo.nombre);
      expect(tarjeta.systemPrompt).toContain(lemo.tarjeta);
      expect(tarjeta.rutaCompleta).toBe(lemo.rutaCompleta);
    });

    it("genera resumen con el texto correcto", () => {
      const manim = HABILIDADES_ESTUDIO_AUDIVISUAL.find(h => h.id === "manim")!;
      const resumen = comoCapacidadEstudioAudiovisual(manim, "resumen");
      expect(resumen.systemPrompt).toContain(manim.resumen);
    });
  });

  describe("ATRIBUCIONES_ESTUDIO_AUDIVISUAL", () => {
    it("contiene atribuciones para todas las herramientas principales", () => {
      expect(ATRIBUCIONES_ESTUDIO_AUDIVISUAL).toHaveProperty("lemo-opuscar");
      expect(ATRIBUCIONES_ESTUDIO_AUDIVISUAL).toHaveProperty("manim");
      expect(ATRIBUCIONES_ESTUDIO_AUDIVISUAL).toHaveProperty("blender-mcp");
      expect(ATRIBUCIONES_ESTUDIO_AUDIVISUAL).toHaveProperty("reverse-any-video");
      expect(ATRIBUCIONES_ESTUDIO_AUDIVISUAL).toHaveProperty("higgsfield");
    });
  });
});