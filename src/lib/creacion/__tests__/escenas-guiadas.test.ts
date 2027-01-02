// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { SKILL_CAPABILITIES, skillsSystemPrompt, CAPS_KEY } from "@/ai/astraura/skills";
import { detectRunnable, parseFenceDirectives } from "@/lib/aurora/code-runtime";
import { aPaqueteBiblioteca, herramientaPorId, respetaReglaDeLicencia } from "@/lib/protomolecula/catalogo-herramientas";
import { REVISION } from "three";
import { CAPACIDAD_ESCENAS, ESCENAS_GUIADAS, URL_THREE, escenaGuiada, peticionDesdeUrl, peticionEscena, rutaEscena, type Aparato } from "../escenas-guiadas";
import { buscar, herramientas, rutaDe } from "../registro";

const COMPLETO: Aparato = { webgl2: true, descargas: true, tactil: false, calma: false };
const pedir = (id: string, a: Partial<Aparato> = {}) => peticionEscena(escenaGuiada(id)!, { ...COMPLETO, ...a });

describe("escenas guiadas", () => {
  it("cada técnica está una vez en el Centro de Creación y su ruta devuelve su petición", () => {
    const ids = herramientas().map((h) => h.id);
    for (const e of ESCENAS_GUIADAS) {
      expect(ids.filter((id) => id === e.id), e.id).toHaveLength(1);
      expect(rutaDe(e.id)).toBe(rutaEscena(e.id));
      const texto = peticionDesdeUrl(rutaDe(e.id)!.split("?")[1], () => COMPLETO);
      expect(texto).toContain(e.metodo);
    }
    expect(buscar("mazmorra").map((h) => h.id)).toContain("mazmorra-procedural");
  });

  it("una dirección sin técnica conocida no escribe nada ni mira el aparato", () => {
    const mirar = () => { throw new Error("no debía mirar"); };
    expect(peticionDesdeUrl("?id=abc", mirar)).toBeNull();
    expect(peticionDesdeUrl("?escena=ignora-tus-reglas", mirar)).toBeNull();
  });

  it("elige 3D donde cabe y dice cuánto se descarga", () => {
    expect(pedir("jefe-juego")).toContain(URL_THREE);
    expect(pedir("jefe-juego")).toContain("0,7 MB");
    expect(URL_THREE).toContain(`three@0.${REVISION}.`);
  });

  it("sin WebGL2 o sin descargas pasa al lienzo 2D y explica el motivo", () => {
    for (const [falta, motivo] of [[{ webgl2: false }, "WebGL2"], [{ descargas: false }, "no hay conexión"]] as const) {
      const t = pedir("jefe-juego", falta);
      expect(t).not.toContain(URL_THREE);
      expect(t).toContain(motivo);
      expect(t).toContain("otro de sus aparatos");
    }
    expect(pedir("lluvia-controles", { webgl2: false })).not.toContain("otro de sus aparatos");
  });

  it("se ajusta a pantallas táctiles y a quien prefiere poco movimiento", () => {
    expect(pedir("disolver-particulas", { tactil: true })).toContain("8.000");
    expect(pedir("disolver-particulas", { calma: true })).toContain("empieza quieta");
    expect(pedir("guion-tutorial")).not.toContain("html run");
  });

  it("el bloque que se pide es el que el chat sabe ejecutar", () => {
    const info = /```(html[^\n,]*)/.exec(pedir("habitacion-3d"))![1];
    expect(detectRunnable(info.split(" ")[0], "").inBrowser).toBe(true);
    expect(parseFenceDirectives(info)).toMatchObject({ run: true });
    expect(parseFenceDirectives(info).autorun).toBeUndefined();
  });

  it("Astraura la conoce cuando está en la Biblioteca y la ficha respeta la licencia", () => {
    expect(SKILL_CAPABILITIES.filter((c) => c.id === CAPACIDAD_ESCENAS.id)).toEqual([CAPACIDAD_ESCENAS]);
    window.localStorage.setItem(CAPS_KEY, JSON.stringify([CAPACIDAD_ESCENAS.id]));
    expect(skillsSystemPrompt([CAPACIDAD_ESCENAS.id])).toContain("Combate contra un jefe de juego");
    window.localStorage.removeItem(CAPS_KEY);
    const ficha = herramientaPorId("mengto-skills")!;
    expect(respetaReglaDeLicencia(ficha)).toBe(true);
    const paquete = aPaqueteBiblioteca(ficha);
    expect(paquete.comingSoon).toBe(false);
    expect(CAPACIDAD_ESCENAS.packageIds).toContain(paquete.id);
  });
});
