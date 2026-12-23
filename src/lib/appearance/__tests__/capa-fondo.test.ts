import { describe, expect, it } from "vitest";
import { ajusteDeCapa, CAPA_DEFECTO, estiloTextura, normalizarCapa, TEXTURAS_CAPA } from "@/lib/appearance/capa-fondo";
import { PRESETS_INICIO } from "@/lib/estilos/presets-inicio";

describe("capa del fondo", () => {
  it("sin configurar queda como de fábrica", () => {
    expect(normalizarCapa(undefined)).toEqual(CAPA_DEFECTO);
    expect(estiloTextura(normalizarCapa(undefined))).toBeNull();
  });

  it("recorta lo que llega de fuera", () => {
    expect(normalizarCapa({ opacidad: 9, velo: -1, latido: "sí", textura: "url(x)", texturaFuerza: NaN, texturaTamano: 50 }))
      .toEqual({ ...CAPA_DEFECTO, texturaTamano: 3 });
  });

  it("solo Spline, WebGL y vídeo llevan la capa de fábrica", () => {
    expect(ajusteDeCapa("spline")).toBe("opacidad");
    expect(ajusteDeCapa("webgl")).toBe("opacidad");
    expect(ajusteDeCapa("gradient")).toBe("velo");
    expect(ajusteDeCapa("living")).toBe("velo");
  });

  it("cada textura se dibuja", () => {
    for (const { id } of TEXTURAS_CAPA.filter((t) => t.id !== "ninguna")) {
      const estilo = estiloTextura({ ...CAPA_DEFECTO, textura: id });
      expect(estilo?.maskImage, id).toContain("data:image/svg+xml");
      expect(estilo?.backgroundColor, id).toBe("currentColor");
    }
  });

  it("un estilo de la guía no hereda la capa que la persona tenía", () => {
    for (const p of PRESETS_INICIO) expect(p.config.background.capa, p.id).toEqual(CAPA_DEFECTO);
  });
});
