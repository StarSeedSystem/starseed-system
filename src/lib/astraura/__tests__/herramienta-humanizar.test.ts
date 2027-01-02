/**
 * «Humanizar texto» (REP-blader-humanizer): la habilidad llega al prompt de
 * Astraura, se puede apagar y se ofrece en el Taller y en el Centro de Creación.
 * Todo puro: sin red, sin disco y sin DOM.
 */

import { describe, expect, it } from "vitest";
import { SKILL_CAPABILITIES, skillsSystemPrompt } from "@/ai/astraura/skills";
import { catalogoDeclarado, faltanRequisitos, recomendarPara } from "@/lib/agentes/taller";
import { HERRAMIENTA_HUMANIZAR, alternarHerramienta } from "@/lib/astraura/chat-herramientas";
import { buscar, rutaDe } from "@/lib/creacion/registro";

const ID = "humanizar-texto";

describe("habilidad «Humanizar texto» en el chat", () => {
  it("está una sola vez en el catálogo y encendida por defecto", () => {
    expect(SKILL_CAPABILITIES.filter((c) => c.id === ID)).toEqual([HERRAMIENTA_HUMANIZAR]);
    expect(HERRAMIENTA_HUMANIZAR.defaultOn).toBe(true);
  });

  it("llega al prompt con sus tres modos y el cuidado de los hechos", () => {
    const prompt = skillsSystemPrompt([ID]);
    expect(prompt).toContain("Humanizar texto");
    for (const regla of ["muestra", "solo revisar", "código", "enlaces", "No añadas"]) {
      expect(prompt).toContain(regla);
    }
  });

  it("si la persona la apaga en un chat, deja de viajar en el prompt", () => {
    const todos = SKILL_CAPABILITIES.map((c) => c.id);
    const sinElla = alternarHerramienta(undefined, todos, ID);
    expect(sinElla).not.toContain(ID);
    expect(skillsSystemPrompt(sinElla)).not.toContain("Humanizar texto");
  });
});

describe("«Humanizar texto» en el Taller y en el Centro de Creación", () => {
  it("el Taller la ofrece sin pedir claves y la recomienda en la Mac y en la nube", () => {
    const recurso = catalogoDeclarado().find((r) => r.id === `os:${ID}`);
    expect(recurso?.tipo).toBe("habilidad");
    expect(recurso && faltanRequisitos(recurso, [])).toEqual([]);
    for (const maquina of ["mac", "nube"] as const) {
      const ids = recomendarPara(catalogoDeclarado(), "humanizar la redacción de un borrador", 6, maquina).map((r) => r.id);
      expect(ids[0]).toBe(`os:${ID}`);
    }
  });

  it("el buscador del Centro la encuentra y abre el chat de Astraura", () => {
    expect(buscar("humanizar").map((h) => h.id)).toEqual([ID]);
    expect(rutaDe(ID)).toBe("/agent/chat");
  });
});
