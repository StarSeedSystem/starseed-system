import { describe, it, expect } from "vitest";
import { PASOS_GUIA, CAPITULOS_GUIA, CapituloId } from "../guia-completa";

describe("GUI1218B · Guía completa · entradas Centro de Creación, Calendario, Diseños, Proyectos, Biblioteca, Pruebas", () => {
  it("existe capítulo «creacion» en CAPITULOS_GUIA", () => {
    const ids = CAPITULOS_GUIA.map((c) => c.id);
    expect(ids).toContain("creacion");
  });

  it("existe capítulo «calendario» en CAPITULOS_GUIA", () => {
    const ids = CAPITULOS_GUIA.map((c) => c.id);
    expect(ids).toContain("calendario");
  });

  it("existe capítulo «biblioteca-avanzada» en CAPITULOS_GUIA", () => {
    const ids = CAPITULOS_GUIA.map((c) => c.id);
    expect(ids).toContain("biblioteca-avanzada");
  });

  it("existe capítulo «pruebas» en CAPITULOS_GUIA", () => {
    const ids = CAPITULOS_GUIA.map((c) => c.id);
    expect(ids).toContain("pruebas");
  });

  it("pasos del capítulo «creacion» incluyen Centro de Creación, Diseños y Proyectos", () => {
    const pasosCreacion = PASOS_GUIA.filter((p) => p.capitulo === "creacion");
    const titulos = pasosCreacion.map((p) => p.titulo);
    expect(titulos.some((t) => t.includes("Centro de Creación"))).toBe(true);
    expect(titulos.some((t) => t.includes("Diseños"))).toBe(true);
    expect(titulos.some((t) => t.includes("Proyectos"))).toBe(true);
  });

  it("pasos del capítulo «calendario» incluyen app Calendario y calendarios externos", () => {
    const pasosCalendario = PASOS_GUIA.filter((p) => p.capitulo === "calendario");
    const titulos = pasosCalendario.map((p) => p.titulo);
    expect(titulos.some((t) => t.includes("Calendario"))).toBe(true);
    expect(titulos.some((t) => t.includes("externo") || t.includes("Externo"))).toBe(true);
  });

  it("pasos del capítulo «biblioteca-avanzada» incluyen reseñas, reportes y versiones", () => {
    const pasosBiblio = PASOS_GUIA.filter((p) => p.capitulo === "biblioteca-avanzada");
    const titulos = pasosBiblio.map((p) => p.titulo);
    expect(titulos.some((t) => t.includes("Reseña") || t.includes("reseña"))).toBe(true);
    expect(titulos.some((t) => t.includes("Reporte") || t.includes("reporte"))).toBe(true);
    expect(titulos.some((t) => t.includes("Versión") || t.includes("versión"))).toBe(true);
  });

  it("pasos del capítulo «pruebas» incluyen tabla de pruebas de MetaGenesis", () => {
    const pasosPruebas = PASOS_GUIA.filter((p) => p.capitulo === "pruebas");
    const titulos = pasosPruebas.map((p) => p.titulo);
    expect(titulos.some((t) => t.includes("Tabla") && t.includes("pruebas"))).toBe(true);
  });

  it("el buscador de ajustes encuentra «calendario» (entrada en datos-sistema)", async () => {
    const { GRUPOS_SISTEMA } = await import("@/components/layout/trinity/logic/datos-sistema");
    const todosLosTextos = GRUPOS_SISTEMA.flatMap((g) =>
      g.entradas.map((e) => `${e.rotulo} ${e.sub}`.toLowerCase())
    );
    expect(todosLosTextos.some((t) => t.includes("calendario"))).toBe(true);
  });

  it("el buscador de ajustes encuentra «centro de creación» (entrada en datos-sistema)", async () => {
    const { GRUPOS_SISTEMA } = await import("@/components/layout/trinity/logic/datos-sistema");
    const todosLosTextos = GRUPOS_SISTEMA.flatMap((g) =>
      g.entradas.map((e) => `${e.rotulo} ${e.sub}`.toLowerCase())
    );
    expect(todosLosTextos.some((t) => t.includes("centro de creación") || t.includes("creación"))).toBe(true);
  });

  it("el buscador de ajustes encuentra «diseños» (entrada en datos-sistema)", async () => {
    const { GRUPOS_SISTEMA } = await import("@/components/layout/trinity/logic/datos-sistema");
    const todosLosTextos = GRUPOS_SISTEMA.flatMap((g) =>
      g.entradas.map((e) => `${e.rotulo} ${e.sub}`.toLowerCase())
    );
    expect(todosLosTextos.some((t) => t.includes("diseños") || t.includes("diseño"))).toBe(true);
  });

  it("el buscador de ajustes encuentra «proyectos» (entrada en datos-sistema)", async () => {
    const { GRUPOS_SISTEMA } = await import("@/components/layout/trinity/logic/datos-sistema");
    const todosLosTextos = GRUPOS_SISTEMA.flatMap((g) =>
      g.entradas.map((e) => `${e.rotulo} ${e.sub}`.toLowerCase())
    );
    expect(todosLosTextos.some((t) => t.includes("proyectos") || t.includes("proyecto"))).toBe(true);
  });

  it("no usa el nombre viejo del producto con mayúscula en textos nuevos", () => {
    const todosLosTextos = PASOS_GUIA.flatMap((p) => [p.titulo, p.texto, p.voz, ...(p.puntos ?? [])]).join(" ");
    expect(todosLosTextos).not.toMatch(/Trinity/);
    expect(todosLosTextos).not.toMatch(/Trinidad/);
  });
});
