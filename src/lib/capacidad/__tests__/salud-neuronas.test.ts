import { describe, it, expect } from "vitest";
import {
  clasificarNeurona,
  obtenerEstadisticasGenerales,
  obtenerNeuronasPorCategoria,
  obtenerNeuronasCriticas,
  type EstadoNeuronaSalud,
  type CategoriaSalud,
} from "../salud-neuronas";

function neurona(parcial: Partial<EstadoNeuronaSalud> & { id: string }): EstadoNeuronaSalud {
  return {
    id: parcial.id,
    salud_global: parcial.salud_global ?? 75,
    cpu_pct: parcial.cpu_pct ?? 20,
    memoria_pct: parcial.memoria_pct ?? 30,
    tareas_en_cola: parcial.tareas_en_cola ?? 2,
    latencia_ms: parcial.latencia_ms ?? 150,
  };
}

describe("clasificarNeurona · categorías por salud_global", () => {
  it("clasifica como óptima cuando salud_global > 80", () => {
    expect(clasificarNeurona(neurona({ id: "n1", salud_global: 85 }))).toBe("óptima");
    expect(clasificarNeurona(neurona({ id: "n2", salud_global: 100 }))).toBe("óptima");
  });

  it("clasifica como saludable cuando 60 < salud_global <= 80", () => {
    expect(clasificarNeurona(neurona({ id: "n1", salud_global: 80 }))).toBe("saludable");
    expect(clasificarNeurona(neurona({ id: "n2", salud_global: 61 }))).toBe("saludable");
  });

  it("clasifica como advertencia cuando 40 < salud_global <= 60", () => {
    expect(clasificarNeurona(neurona({ id: "n1", salud_global: 60 }))).toBe("advertencia");
    expect(clasificarNeurona(neurona({ id: "n2", salud_global: 41 }))).toBe("advertencia");
  });

  it("clasifica como crítica cuando salud_global <= 40", () => {
    expect(clasificarNeurona(neurona({ id: "n1", salud_global: 40 }))).toBe("crítica");
    expect(clasificarNeurona(neurona({ id: "n2", salud_global: 0 }))).toBe("crítica");
    expect(clasificarNeurona(neurona({ id: "n3", salud_global: 25 }))).toBe("crítica");
  });
});

describe("obtenerEstadisticasGenerales · porcentajes y totales", () => {
  it("calcula porcentajes de críticas y sanas sobre el total", () => {
    const neuronas = [
      neurona({ id: "n1", salud_global: 90 }), // óptima
      neurona({ id: "n2", salud_global: 70 }), // saludable
      neurona({ id: "n3", salud_global: 50 }), // advertencia
      neurona({ id: "n4", salud_global: 30 }), // crítica
      neurona({ id: "n5", salud_global: 20 }), // crítica
    ];

    const stats = obtenerEstadisticasGenerales(neuronas);

    expect(stats.total).toBe(5);
    expect(stats.porcentaje_criticas).toBe(40); // 2 de 5
    expect(stats.porcentaje_sanas).toBe(60); // 3 de 5 (óptima + saludable)
    expect(stats.porcentaje_advertencia).toBe(20); // 1 de 5
    expect(stats.porcentaje_optimas).toBe(20); // 1 de 5
  });

  it("devuelve ceros para array vacío", () => {
    const stats = obtenerEstadisticasGenerales([]);
    expect(stats.total).toBe(0);
    expect(stats.porcentaje_criticas).toBe(0);
    expect(stats.porcentaje_sanas).toBe(0);
    expect(stats.porcentaje_advertencia).toBe(0);
    expect(stats.porcentaje_optimas).toBe(0);
  });

  it("redondea porcentajes a dos decimales", () => {
    const neuronas = [
      neurona({ id: "n1", salud_global: 90 }),
      neurona({ id: "n2", salud_global: 30 }),
      neurona({ id: "n3", salud_global: 30 }),
    ];

    const stats = obtenerEstadisticasGenerales(neuronas);
    expect(stats.porcentaje_criticas).toBe(66.67); // 2/3 = 66.666...
    expect(stats.porcentaje_sanas).toBe(33.33); // 1/3 = 33.333...
  });
});

describe("obtenerNeuronasPorCategoria · agrupación por categoría", () => {
  it("agrupa neuronas en las cuatro categorías", () => {
    const neuronas = [
      neurona({ id: "optima", salud_global: 90 }),
      neurona({ id: "saludable", salud_global: 70 }),
      neurona({ id: "advertencia", salud_global: 50 }),
      neurona({ id: "critica", salud_global: 30 }),
    ];

    const porCategoria = obtenerNeuronasPorCategoria(neuronas);

    expect(porCategoria.óptima.map((n) => n.id)).toEqual(["optima"]);
    expect(porCategoria.saludable.map((n) => n.id)).toEqual(["saludable"]);
    expect(porCategoria.advertencia.map((n) => n.id)).toEqual(["advertencia"]);
    expect(porCategoria.crítica.map((n) => n.id)).toEqual(["critica"]);
  });

  it("devuelve arrays vacíos para categorías sin neuronas", () => {
    const neuronas = [neurona({ id: "sola", salud_global: 85 })];
    const porCategoria = obtenerNeuronasPorCategoria(neuronas);

    expect(porCategoria.óptima).toHaveLength(1);
    expect(porCategoria.saludable).toHaveLength(0);
    expect(porCategoria.advertencia).toHaveLength(0);
    expect(porCategoria.crítica).toHaveLength(0);
  });
});

describe("obtenerNeuronasCriticas · filtro de neuronas críticas", () => {
  it("devuelve solo las neuronas con salud_global <= 40", () => {
    const neuronas = [
      neurona({ id: "critica1", salud_global: 40 }),
      neurona({ id: "critica2", salud_global: 20 }),
      neurona({ id: "advertencia", salud_global: 50 }),
      neurona({ id: "saludable", salud_global: 70 }),
    ];

    const criticas = obtenerNeuronasCriticas(neuronas);

    expect(criticas.map((n) => n.id)).toEqual(["critica1", "critica2"]);
    expect(criticas).toHaveLength(2);
  });

  it("devuelve array vacío si no hay neuronas críticas", () => {
    const neuronas = [
      neurona({ id: "sana1", salud_global: 90 }),
      neurona({ id: "sana2", salud_global: 70 }),
    ];

    expect(obtenerNeuronasCriticas(neuronas)).toHaveLength(0);
  });
});

describe("exportaciones · funciones públicas disponibles", () => {
  it("exporta clasificarNeurona", () => {
    expect(typeof clasificarNeurona).toBe("function");
  });

  it("exporta obtenerEstadisticasGenerales", () => {
    expect(typeof obtenerEstadisticasGenerales).toBe("function");
  });

  it("exporta obtenerNeuronasPorCategoria", () => {
    expect(typeof obtenerNeuronasPorCategoria).toBe("function");
  });

  it("exporta obtenerNeuronasCriticas", () => {
    expect(typeof obtenerNeuronasCriticas).toBe("function");
  });

  it("exporta tipos EstadoNeuronaSalud y CategoriaSalud", () => {
    // Solo comprobación de tipos en tiempo de compilación
    const _tipo: EstadoNeuronaSalud = neurona({ id: "test" });
    const _cat: CategoriaSalud = "óptima";
    expect(_tipo).toBeDefined();
    expect(_cat).toBeDefined();
  });
});