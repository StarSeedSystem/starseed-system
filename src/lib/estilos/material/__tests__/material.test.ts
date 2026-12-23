import { describe, expect, it } from "vitest";
import { componerMaterial, cssMaterial, idTono, idTransparencia, leerMaterial, MATERIAL_DE_SERIE, resolverTono, resolverTransparencia, TONOS_CLAROS, TONOS_OSCUROS, TRANSPARENCIAS } from "../material";

describe("material de los elementos", () => {
  it("conserva los ids que usan los temas de bienvenida", () => {
    expect(TRANSPARENCIAS.map((x) => x.id)).toEqual(["solido", "velado", "esmerilado", "cristal", "agua", "etereo"]);
    expect(TONOS_OSCUROS.map((x) => x.id)).toEqual(["medianoche", "grafito", "tinta", "ciruela", "selva", "cacao"]);
    expect(TONOS_CLAROS.map((x) => x.id)).toEqual(["nieve", "perla", "arena", "salvia", "cielo", "lavanda"]);
  });
  it("sin elección no pinta nada: el OS queda como siempre", () => {
    expect(cssMaterial(MATERIAL_DE_SERIE)).toBe("");
    expect(cssMaterial(leerMaterial(undefined))).toBe("");
    expect(componerMaterial(MATERIAL_DE_SERIE)).toBeUndefined();
  });
  it("compone y lee lo mismo; lo desconocido queda de serie", () => {
    const p = { transparencia: "velado", oscuro: "tinta", claro: "perla" };
    expect(leerMaterial(componerMaterial(p))).toEqual(p);
    expect(leerMaterial("velado:url(x):}body{")).toEqual({ transparencia: "velado", oscuro: "serie", claro: "serie" });
  });
  it("lo hecho a medida se acota para que el texto se lea", () => {
    expect(resolverTono("oscuro", idTono("oscuro", 200, 99, 60))).toMatchObject({ s: 70, l: 16 });
    expect(resolverTono("claro", idTono("claro", 200, 20, 10))).toMatchObject({ l: 88 });
    expect(resolverTransparencia(idTransparencia(0, 99))).toMatchObject({ opacidad: 0.1, desenfoque: 48 });
  });
  it("cada tono toca solo su modo", () => {
    const oscuro = cssMaterial({ ...MATERIAL_DE_SERIE, oscuro: "tinta" }), claro = cssMaterial({ ...MATERIAL_DE_SERIE, claro: "perla" });
    expect(oscuro).toContain("html:is(.dark,.natural,.glass)");
    expect(oscuro).not.toContain("html:not(");
    expect(claro).not.toContain("html:is(");
  });
  it("las ventanas flotantes nunca bajan del mínimo legible y sólido no desenfoca", () => {
    expect(cssMaterial({ ...MATERIAL_DE_SERIE, transparencia: "etereo" })).toMatch(/bg-popover[^}]*\/ 0\.84\)/);
    expect(cssMaterial({ ...MATERIAL_DE_SERIE, transparencia: "solido" })).not.toContain("blur(");
  });
});
