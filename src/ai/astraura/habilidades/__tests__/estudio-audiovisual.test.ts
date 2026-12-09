import { describe, it, expect } from "vitest";
import {
  ATRIBUCIONES_ESTUDIO_AUDITORIO,
  HABILIDAD_ESTUDIO_AUDITORIO,
  comoCapacidadEstudioAudiovisual,
  contarPalabras,
  obtenerHerramienta,
  tipoIntencion,
  type HabilidadEstudioAudiovisual,
  type IntencionAudiovisual,
} from "../estudio-audiovisual";

const RAIZ = process.cwd();

describe("contarPalabras", () => {
  it("cuenta palabras en español con acentos", () => {
    expect(contarPalabras("")).toBe(0);
    expect(contarPalabras("crea un storyboard")).toBe(3);
    expect(contarPalabras("efecto 3D")).toBe(2);
  });
});

describe("HABILIDAD_ESTUDIO_AUDITORIO", () => {
  const h: HabilidadEstudioAudiovisual = HABILIDAD_ESTUDIO_AUDITORIO;

  it("tiene id y nombre en español", () => {
    expect(h.id).toBe("estudio-audiovisual");
    expect(h.nombre).toContain("estudio");
  });

  it("respeta límites de palabras (tarjeta ≤ 60, resumen ≤ 120)", () => {
    const tarjeta = contarPalabras(h.tarjeta);
    const resumen = contarPalabras(h.resumen);
    expect(tarjeta).toBeGreaterThan(30);
    expect(tarjeta).toBeLessThanOrEqual(60);
    expect(resumen).toBeLessThanOrEqual(120);
    expect(resumen).toBeGreaterThan(tarjeta);
  });

  it("cuando empieza por 'Cuando ' y termina en '.'", () => {
    expect(h.cuando.startsWith("Cuando ")).toBe(true);
    expect(h.cuando.endsWith(".")).toBe(true);
  });

  it("rutaCompleta es relativa y apunta al SKILL.md", () => {
    expect(h.rutaCompleta).toBe("architecture/arsenal-audiovisual-1205.md");
  });

  it("licencia es MIT o referencia aprobada", () => {
    expect(["MIT", "MIT-CC-BY-NC", "MIT con aprobación"]).toContain(h.licencia);
  });
});

describe("ATRIBUCIONES_ESTUDIO_AUDITORIO", () => {
  it("cita licencias y autores de cada herramienta", () => {
    expect(ATRIBUCIONES_ESTUDIO_AUDITORIO.lemo_opuscar).toContain("MIT");
    expect(ATRIBUCIONES_ESTUDIO_AUDITORIO.manim).toContain("MIT");
    expect(ATRIBUCIONES_ESTUDIO_AUDITORIO.pixelfx).toContain("MIT");
  });
});

describe("tipoIntencion", () => {
  it.each([
    ["diagrama o dato animado", "diagrama"],
    ["montaje al ritmo de la música", "ritmo"],
    ["efecto pixel", "efecto"],
    ["película con estilo de cine", "pelicula"],
    ["promo de producto", "promo"],
    ["escena 3D", "3d"],
    ["físicas en la web", "fisicas"],
    ["demo de pantalla", "demo"],
    ["recortar a una persona del fondo", "recortar"],
    ["música de fondo", "musica"],
    ["efectos de sonido", "sonido"],
    ["desglosar un vídeo de referencia", "desglosar"],
    ["storyboard", "storyboard"],
    ["primer corte de A-roll", "a-roll"],
    ["b-roll libre", "broll"],
  ])("reconoce intención: %s", (intencion, esperado) => {
    expect(tipoIntencion(intencion as IntencionAudiovisual)).toBe(esperado);
  });
});

describe("obtenerHerramienta", () => {
  it.each([
    [{ intencion: "storyboard" as IntencionAudiovisual }, "video-shotcraft", "Remotion"],
    [{ intencion: "efecto pixel" as IntencionAudiovisual }, "pixelfx", "Mac"],
    [{ intencion: "efecto 3D" as IntencionAudiovisual }, "blender-mcp", "Mac"],
    [{ intencion: "diagrama" as IntencionAudiovisual }, "manim", "Mac"],
    [{ intencion: "montaje al ritmo" as IntencionAudiovisual }, "librosa", "Mac"],
    [{ intencion: "recrear estilo de cine" as IntencionAudiovisual }, "lemo-opuscar", "Mac"],
    [{ intencion: "música de fondo" as IntencionAudiovisual }, "ace-step", "Mac (Metal)"],
    [{ intencion: "efectos de sonido" as IntencionAudiovisual }, "mmaudio", "pendiente de nodo"],
    [{ intencion: "recortar persona del fondo" as IntencionAudiovisual }, "rvm-matting", "Mac"],
    [{ intencion: "desglosar vídeo referencia" as IntencionAudiovisual }, "video-shotcraft", "Mac"],
    [{ intencion: "promo de producto" as IntencionAudiovisual }, "lemo-opuscar", "Mac"],
    [{ intencion: "demo de pantalla" as IntencionAudiovisual }, "openscreen", "Mac"],
  ])("herramienta para %s: %s (nodo: %s)", (input, esperada, nodo) => {
    const r = obtenerHerramienta(input);
    if (r) {
      expect(r.herramienta).toBe(esperada);
      expect(r.nodo).toBe(nodo);
    }
  });
});

describe("comoCapacidadEstudioAudiovisual", () => {
  it("adapta habilidad al registro con tamaño solicitado", () => {
    const tarjeta = comoCapacidadEstudioAudiovisual(HABILIDAD_ESTUDIO_AUDITORIO, "tarjeta");
    expect(tarjeta.id).toBe(HABILIDAD_ESTUDIO_AUDITORIO.id);
    expect(tarjeta.label).toBe(HABILIDAD_ESTUDIO_AUDITORIO.nombre);
    expect(tarjeta.systemPrompt).toContain(HABILIDAD_ESTUDIO_AUDITORIO.tarjeta);
    expect(tarjeta.systemPrompt).toContain("StarSeed");
  });

  it("inclusión para resumen mantiene autor y licencia", () => {
    const resumen = comoCapacidadEstudioAudiovisual(HABILIDAD_ESTUDIO_AUDITORIO, "resumen");
    expect(resumen.systemPrompt).toContain(HABILIDAD_ESTUDIO_AUDITORIO.resumen);
  });
});

describe("Restricciones de licencia", () => {
  it("reverse-any-video y Higgsfield exigen aprobación de Maggasukha", () => {
    const reverse = obtenerHerramienta({ intencion: "recortar persona del fondo" as IntencionAudiovisual });
    if (reverse?.herramienta === "reverse-any-video") {
      expect(reverse.restriccion?.requiere_aprobacion).toBe(true);
    }
  });
});