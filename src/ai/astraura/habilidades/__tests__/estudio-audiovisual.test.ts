import { describe, it, expect } from "vitest";
import {
  HABILIDADES_ESTUDIO_AUDIVISUAL,
  obtenerHerramienta,
  estudioAudiovisual,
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
});