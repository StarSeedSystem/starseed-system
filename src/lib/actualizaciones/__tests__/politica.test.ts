import { describe, expect, it } from "vitest";
import { CAPAS_ORDEN, type CapaActualizacion } from "../manifiesto";
import {
  VENTANA_NOCTURNA, decidirPolitica, politicaPorDefecto, sanearPolitica,
} from "../politica";
describe("politicaPorDefecto", () => {
  it("perfil-privado: datos e interfaz automáticas; sw automática solo en la neurona elegida; servicios/modelos/nativa manual", () => {
    const p = politicaPorDefecto("perfil-privado");
    expect(p.datos.modo).toBe("automatica-todas");
    expect(p.interfaz.modo).toBe("automatica-todas");
    expect(p.sw.modo).toBe("automatica-esta");
    expect(p.servicios.modo).toBe("manual");
    expect(p.modelos.modo).toBe("manual");
    expect(p.nativa.modo).toBe("manual");
  });
  it("pagina-publica: todo lo declarativo (incluido sw) sigue la rama estable sola", () => {
    const p = politicaPorDefecto("pagina-publica");
    expect(p.datos.modo).toBe("automatica-todas");
    expect(p.interfaz.modo).toBe("automatica-todas");
    expect(p.sw.modo).toBe("automatica-todas");
    expect(p.servicios.modo).toBe("manual");
    expect(p.modelos.modo).toBe("manual");
    expect(p.nativa.modo).toBe("manual");
  });
  it("grupo-jerarquico se comporta como un perfil privado", () => {
    expect(politicaPorDefecto("grupo-jerarquico")).toEqual(politicaPorDefecto("perfil-privado"));
  });
  it("grupo-democratico tiene los mismos modes que perfil-privado", () => {
    expect(politicaPorDefecto("grupo-democratico")).toEqual(politicaPorDefecto("perfil-privado"));
  });
  it("OS programa modelos en ventana nocturna y entrega capas en orden", () => {
    const p = politicaPorDefecto("os" as Parameters<typeof politicaPorDefecto>[0]);
    expect(p.datos.modo).toBe("automatica-todas");
    expect(p.interfaz.modo).toBe("automatica-todas");
    expect(p.sw.modo).toBe("automatica-todas");
    expect(p.servicios.modo).toBe("manual");
    expect(p.modelos.modo).toBe("programada");
    expect(p.modelos.ventana).toEqual(VENTANA_NOCTURNA);
    expect(p.nativa.modo).toBe("manual");
  });
});
describe("decidirPolitica", () => {
  const baseCtx: { ahoraH: number; esNeuronaElegida: boolean; aprobada: boolean; requiereAprobacion: boolean } = { ahoraH: 10, esNeuronaElegida: true, aprobada: true, requiereAprobacion: false };
  it("automática en todas → aplicar", () => {
    expect(decidirPolitica({ modo: "automatica-todas" }, baseCtx)).toBe("aplicar");
  });
  it("automática en esta: solo la neurona elegida aplica", () => {
    expect(decidirPolitica({ modo: "automatica-esta" }, baseCtx)).toBe("aplicar");
    expect(decidirPolitica({ modo: "automatica-esta" }, { ...baseCtx, esNeuronaElegida: false })).toBe("avisar");
  });
  it("manual siempre avisa", () => {
    expect(decidirPolitica({ modo: "manual" }, baseCtx)).toBe("avisar");
  });
  it("programada: dentro de [desdeH, hastaH) aplica", () => {
    expect(decidirPolitica({ modo: "programada", ventana: { desdeH: 10, hastaH: 14 } }, { ...baseCtx, ahoraH: 10 })).toBe("aplicar");
    expect(decidirPolitica({ modo: "programada", ventana: { desdeH: 10, hastaH: 14 } }, { ...baseCtx, ahoraH: 13 })).toBe("aplicar");
  });
  it("programada: en el borde final espera", () => {
    expect(decidirPolitica({ modo: "programada", ventana: { desdeH: 10, hastaH: 14 } }, { ...baseCtx, ahoraH: 14 })).toBe("esperar");
  });
  it("programada que cruza la medianoche: cubre la noche", () => {
    expect(decidirPolitica({ modo: "programada", ventana: { desdeH: 22, hastaH: 4 } }, { ...baseCtx, ahoraH: 23 })).toBe("aplicar");
    expect(decidirPolitica({ modo: "programada", ventana: { desdeH: 22, hastaH: 4 } }, { ...baseCtx, ahoraH: 2 })).toBe("aplicar");
  });
  it("programada con desdeH = hastaH es ventana de 24 h", () => {
    expect(decidirPolitica({ modo: "programada", ventana: { desdeH: 5, hastaH: 5 } }, { ...baseCtx, ahoraH: 17 })).toBe("aplicar");
  });
  it("programada sin ventana espera", () => {
    expect(decidirPolitica({ modo: "programada" }, baseCtx)).toBe("esperar");
  });
  it("sin aprobación se espera aunque la política sea automática en todas", () => {
    const ctxSinAprob: { ahoraH: number; esNeuronaElegida: boolean; aprobada: boolean; requiereAprobacion: boolean } = { ahoraH: 12, esNeuronaElegida: true, aprobada: false, requiereAprobacion: true };
    expect(decidirPolitica({ modo: "automatica-todas" }, ctxSinAprob)).toBe("esperar");
  });
  it("con aprobación vuelve a decidir por el modo", () => {
    expect(decidirPolitica({ modo: "automatica-todas" }, { ...baseCtx, aprobada: true })).toBe("aplicar");
    expect(decidirPolitica({ modo: "manual" }, { ...baseCtx, aprobada: true })).toBe("avisar");
  });
});
describe("sanearPolitica", () => {
  it("basura (nulo, primitivos o array) → todas las capas en manual, en orden", () => {
    for (const basura of [null, undefined, 7, "algo", ["datos"]]) {
      const p = sanearPolitica(basura);
      expect(Object.keys(p)).toEqual(CAPAS_ORDEN);
      expect(CAPAS_ORDEN.every((c) => p[c].modo === "manual")).toBe(true);
    }
  });
  it("ignora capas desconocidas y no las cuela en el resultado", () => {
    const p = sanearPolitica({ widgets: { modo: "automatica-todas" }, datos: { modo: "automatica-todas" } });
    expect(Object.keys(p)).toEqual(CAPAS_ORDEN);
    expect(Object.keys(p)).not.toContain("widgets");
    expect(p.datos.modo).toBe("automatica-todas");
  });
  it("modo inventado → manual; lo válido sobrevive", () => {
    const p = sanearPolitica({ interfaz: { modo: "automatica-todas" }, datos: { modo: "magia" } });
    expect(p.interfaz.modo).toBe("automatica-todas");
    expect(p.datos).toEqual({ modo: "manual" });
    expect(p.servicios.modo).toBe("manual");
  });
  it("programada con ventana inválida → nocturna; con ventana válida → se conserva", () => {
    expect(sanearPolitica({ datos: { modo: "programada", ventana: { desdeH: 30 } } }).datos)
      .toEqual({ modo: "programada", ventana: { desdeH: 3, hastaH: 6 } });
    expect(sanearPolitica({ modelos: { modo: "programada", ventana: { desdeH: 22, hastaH: 4 } } }).modelos)
      .toEqual({ modo: "programada", ventana: { desdeH: 22, hastaH: 4 } });
  });
  it("modo programado válido se conserva", () => {
    const p = sanearPolitica({ datos: { modo: "programada", ventana: { desdeH: 2, hastaH: 5 } } }).datos;
    expect(p).toEqual({ modo: "programada", ventana: { desdeH: 2, hastaH: 5 } });
  });
  it("ignora ventana en modo no programado", () => {
    const p = sanearPolitica({ datos: { modo: "automatica-todas", ventana: { desdeH: 0, hastaH: 23 } } }).datos;
    expect(p).toEqual({ modo: "automatica-todas" });
  });
});