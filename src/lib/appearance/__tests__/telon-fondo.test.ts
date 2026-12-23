import { describe, expect, it } from "vitest";
import { PRESETS_INICIO } from "@/lib/estilos/presets-inicio";
import { telonDe } from "@/lib/appearance/telon-fondo";

const base = { value: "", overlayColor: "black", overlayOpacity: 0 } as const;

describe("telón de fondo", () => {
  it("pinta el color, el degradado o la imagen elegidos", () => {
    expect(telonDe({ ...base, type: "solid", value: "#fff" }).propio).toEqual({ background: "#fff" });
    expect(telonDe({ ...base, type: "gradient", value: "linear-gradient(red, blue)" }).propio)
      .toEqual({ background: "linear-gradient(red, blue)" });
    const imagen = telonDe({ ...base, type: "image", value: "/a'b.jpg", overlayColor: "white", overlayOpacity: 0.3 }).propio;
    expect(imagen?.backgroundImage).toBe("linear-gradient(rgba(255, 255, 255, 0.3), rgba(255, 255, 255, 0.3)), url('/a%27b.jpg')");
  });

  it("se pone detrás del fondo vivo y no cambia con el fondo actual", () => {
    expect(telonDe({ ...base, type: "living" })).toEqual({ propio: null, detras: true });
    expect(telonDe({ ...base, type: "spline" })).toEqual({ propio: null, detras: false });
    expect(telonDe({ ...base, type: "gradient" })).toEqual({ propio: null, detras: false });
    expect(telonDe(undefined)).toEqual({ propio: null, detras: false });
  });

  it("ningún estilo de la guía queda tapado por el telón", () => {
    for (const preset of PRESETS_INICIO) {
      const telon = telonDe(preset.config.background);
      expect(telon.propio !== null || telon.detras, preset.id).toBe(true);
    }
  });
});
