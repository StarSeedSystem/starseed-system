import { describe, expect, it } from "vitest";
import { TERMINOS } from "@/lib/malla/internet-gratuito/ajustes";
import { AVISO_TERMINOS_RED, SECCIONES_TERMINOS, VERSION_TERMINOS_RED, seccionTerminos } from "../terminos-red";

describe("términos de la red", () => {
  it("cubren el uso del sistema y cada área social, sin apartados vacíos ni repetidos", () => {
    const ids = SECCIONES_TERMINOS.map((s) => s.id);
    expect(ids).toEqual(expect.arrayContaining(["uso", "cuenta", "privacidad", "politica", "educacion", "cultura", "grupos", "libreria", "astraura", "malla", "convivencia", "cambios"]));
    expect(new Set(ids).size).toBe(ids.length);
    for (const s of SECCIONES_TERMINOS) expect(s.puntos.length, s.id).toBeGreaterThan(1);
  });

  it("los del internet gratuito son los mismos que acepta cada aparato", () => {
    expect(seccionTerminos("malla").puntos).toEqual(expect.arrayContaining([...TERMINOS]));
  });

  it("no prometen cifrado de extremo a extremo en la nube", () => {
    expect(seccionTerminos("privacidad").puntos.join(" ")).toContain("hoy no van cifrados de extremo a extremo");
  });

  it("remiten a las leyes locales y dicen que por la red responde la red misma, sin fijar país ni edad", () => {
    const uso = seccionTerminos("uso").puntos.join(" ");
    expect(uso).toContain("Respeta las leyes del lugar donde estés");
    expect(uso).toContain("Por la red responde la red misma");
    expect(SECCIONES_TERMINOS.flatMap((s) => s.puntos).join(" ")).not.toMatch(/\b\d{1,2} años\b/);
  });

  it("subir la versión vuelve a pedir la aceptación", () => {
    expect(AVISO_TERMINOS_RED).toContain(`v${VERSION_TERMINOS_RED}`);
    expect(() => seccionTerminos("no-existe")).toThrow();
  });
});
