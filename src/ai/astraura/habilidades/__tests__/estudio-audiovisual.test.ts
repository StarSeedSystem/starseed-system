import { describe, it, expect } from "vitest";
import {
  INTENCIONES_ESTUDIO_AUDIOVISUAL,
  herramientaPorIntencion,
  type HerramientaAudiovisual,
} from "../estudio-audiovisual";

const INTENCIONES_ESPERADAS = [
  "diagrama o dato animado",
  "montaje al ritmo",
  "efecto pixel",
  "película con estilo de cine",
  "promo de producto",
  "escena 3D",
  "físicas en la web",
  "demo de pantalla",
  "recortar a una persona del fondo",
  "música de fondo",
  "efectos de sonido",
  "desglosar un vídeo de referencia",
  "storyboard",
  "primer corte de A-roll",
  "b-roll libre",
] as const;

describe("INTENCIONES_ESTUDIO_AUDIOVISUAL", () => {
  it("tiene las 15 intenciones del contrato", () => {
    expect(Object.keys(INTENCIONES_ESTUDIO_AUDIOVISUAL)).toEqual(INTENCIONES_ESPERADAS);
  });

  it.each(INTENCIONES_ESPERADAS)("%s devuelve herramienta con todos los campos", (intencion) => {
    const h = INTENCIONES_ESTUDIO_AUDIOVISUAL[intencion];
    expect(h.herramienta).toBeDefined();
    expect(h.herramienta.length).toBeGreaterThan(0);
    expect(h.nodo).toBeDefined();
    expect(h.nodo.length).toBeGreaterThan(0);
    expect(h.como).toBeDefined();
    expect(h.como.length).toBeGreaterThan(0);
    expect(h.licencia).toBeDefined();
    expect(h.licencia.length).toBeGreaterThan(0);
  });

  it("las licencias mencionan restricciones clave (NC, aprobación, GPL)", () => {
    const h = INTENCIONES_ESTUDIO_AUDIOVISUAL;
    expect(h["película con estilo de cine"].licencia).toMatch(/CC BY-NC|no redistribuir/i);
    expect(h["desglosar un vídeo de referencia"].licencia).toMatch(/aprobación|HeyGen|créditos/i);
    expect(h["efectos de sonido"].licencia).toMatch(/CC BY-NC|no comercial|previz/i);
    expect(h["recortar a una persona del fondo"].licencia).toMatch(/GPL/i);
    expect(h["escena 3D"].licencia).toMatch(/GPL/i);
  });

  it("los nodos son válidos (mac, maggabox, o pendiente)", () => {
    const nodosValidos = ["mac", "maggabox", "pendiente"];
    for (const h of Object.values(INTENCIONES_ESTUDIO_AUDIOVISUAL)) {
      expect(nodosValidos.some((n) => h.nodo.includes(n))).toBe(true);
    }
  });

  it("el campo como coincide con el texto de arsenal_audiovisual.py", () => {
    const h = INTENCIONES_ESTUDIO_AUDIOVISUAL;
    expect(h["diagrama o dato animado"].como).toContain("manim");
    expect(h["montaje al ritmo"].como).toContain("librosa");
    expect(h["efecto pixel"].como).toContain("pixelfx");
    expect(h["película con estilo de cine"].como).toContain("lemo-opuscar");
    expect(h["promo de producto"].como).toContain("video-shotcraft");
    expect(h["escena 3D"].como).toContain("blender");
    expect(h["físicas en la web"].como).toContain("rapier");
    expect(h["demo de pantalla"].como).toContain("openscreen");
    expect(h["recortar a una persona del fondo"].como).toContain("rvm_matting");
    expect(h["música de fondo"].como).toContain("musica_ace");
    expect(h["efectos de sonido"].como).toContain("sincronizados");
    expect(h["desglosar un vídeo de referencia"].como).toContain("reverse-any-video");
    expect(h["storyboard"].como).toContain("storyboard");
    expect(h["primer corte de A-roll"].como).toContain("rough-cut");
    expect(h["b-roll libre"].como).toContain("b-roll");
  });
});

describe("herramientaPorIntencion", () => {
  it("devuelve la herramienta para cada intención conocida", () => {
    for (const intencion of INTENCIONES_ESPERADAS) {
      const resultado = herramientaPorIntencion(intencion);
      expect(resultado).not.toBeNull();
      expect(resultado?.herramienta).toBe(INTENCIONES_ESTUDIO_AUDIOVISUAL[intencion].herramienta);
    }
  });

  it("es insensible a mayúsculas y espacios extra", () => {
    expect(herramientaPorIntencion("DIAGRAMA O DATO ANIMADO")?.herramienta).toBe("Manim");
    expect(herramientaPorIntencion("  efecto pixel  ")?.herramienta).toBe("pixelfx");
    expect(herramientaPorIntencion("Película Con Estilo De Cine")?.herramienta).toBe("Lemo-Opuscar");
  });

  it("devuelve null para intención desconocida", () => {
    expect(herramientaPorIntencion("intención inventada")).toBeNull();
    expect(herramientaPorIntencion("")).toBeNull();
  });
});

describe("invariantes de tipo HerramientaAudiovisual", () => {
  it("todos los campos son strings no vacíos", () => {
    for (const h of Object.values(INTENCIONES_ESTUDIO_AUDIOVISUAL)) {
      expect(typeof h.herramienta).toBe("string");
      expect(typeof h.nodo).toBe("string");
      expect(typeof h.como).toBe("string");
      expect(typeof h.licencia).toBe("string");
      expect(h.herramienta.length).toBeGreaterThan(0);
      expect(h.nodo.length).toBeGreaterThan(0);
      expect(h.como.length).toBeGreaterThan(0);
      expect(h.licencia.length).toBeGreaterThan(0);
    }
  });
});
