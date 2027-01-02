import { describe, it, expect } from "vitest";
import {
  RECURSOS_NAVEGADOR,
  catalogoDeclarado,
  consultarViasNavegador,
  disponibleEn,
  recomendarPara,
  type RecursoNavegador,
} from "@/lib/agentes/taller";

const OBSCURA_ID = "os:obscura";
const CONECTADO = "OBSCURA_MCP_CONECTADO";

describe("RECURSOS_NAVEGADOR incluye obscura", () => {
  it("declara obscura con identificador único", () => {
    const obscura = RECURSOS_NAVEGADOR.find((r) => r.id === OBSCURA_ID);
    expect(obscura).toBeDefined();
    const ids = RECURSOS_NAVEGADOR.map((r) => r.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("no lleva claves en el catálogo", () => {
    const obscura = RECURSOS_NAVEGADOR.find((r) => r.id === OBSCURA_ID);
    const texto = JSON.stringify(obscura);
    expect(texto).not.toContain("sk-");
    expect(texto).not.toContain("Bearer");
  });

  it("tiene máquina 'cualquiera' (funciona en Mac, Windows, Linux, servidor)", () => {
    const obscura = RECURSOS_NAVEGADOR.find((r) => r.id === OBSCURA_ID);
    expect(obscura?.maquina).toBe("cualquiera");
    expect(disponibleEn(obscura!, "mac")).toBe(true);
    expect(disponibleEn(obscura!, "nube")).toBe(true);
  });

  it("declara capacidades, límites, requisitos y comprobación inocua", () => {
    const obscura = RECURSOS_NAVEGADOR.find((r) => r.id === OBSCURA_ID) as RecursoNavegador;
    expect(obscura?.capacidades.length).toBeGreaterThan(0);
    expect(obscura?.limites.length).toBeGreaterThan(0);
    expect(obscura?.requiere).toContain(CONECTADO);
    expect(obscura?.comprobacion.accion.length).toBeGreaterThan(0);
    expect(obscura?.comprobacion.disponibleSi.length).toBeGreaterThan(0);
  });

  it("entra entero en el catálogo declarado", () => {
    const ids = catalogoDeclarado().map((r) => r.id);
    expect(ids).toContain(OBSCURA_ID);
  });

  it("explica en la descripción la descarga y qué hacer donde no cabe", () => {
    const obscura = RECURSOS_NAVEGADOR.find((r) => r.id === OBSCURA_ID);
    expect(obscura?.descripcion).toContain("30 MB");
    expect(obscura?.descripcion).toContain("otro aparato o servidor propio");
    expect(obscura?.privacidad).toBeTruthy();
  });
});

describe("consultarViasNavegador con obscura", () => {
  it("en 'mac' y 'nube' es la vía elegida si es la única comprobada", () => {
    for (const maquina of ["mac", "nube"] as const) {
      const consulta = consultarViasNavegador({ maquina, comprobacionesSuperadas: [CONECTADO] });
      expect(consulta.viaPreferida?.id).toBe(OBSCURA_ID);
    }
  });

  it("no se ofrece sin comprobar y dice qué falta", () => {
    const consulta = consultarViasNavegador({ maquina: "nube", comprobacionesSuperadas: [] });
    const via = consulta.vias.find((v) => v.recurso.id === OBSCURA_ID);
    expect(via?.disponible).toBe(false);
    expect(via?.requisitosFaltantes).toEqual([CONECTADO]);
  });

  it("no desplaza a una vía anterior que también responde (orden de catálogo)", () => {
    const consulta = consultarViasNavegador({
      maquina: "nube",
      comprobacionesSuperadas: [CONECTADO, "ASTRAURA_158_BROWSER_TOOL_SANO"],
    });
    expect(consulta.viaPreferida?.id).toBe("astraura:browser-tool");
  });
});

describe("recomendarPara con obscura", () => {
  it("se recomienda en la nube para tareas de headless/stealth/captura", () => {
    const salida = recomendarPara(catalogoDeclarado(), "navegador headless stealth captura pdf", 6, "nube");
    expect(salida.map((r) => r.id)).toContain(OBSCURA_ID);
  });

  it("se recomienda en la Mac para tareas de javascript ligero", () => {
    const salida = recomendarPara(catalogoDeclarado(), "ejecutar javascript en página ligera", 6, "mac");
    expect(salida.map((r) => r.id)).toContain(OBSCURA_ID);
  });
});
