import { describe, it, expect } from "vitest";
import {
  clasificarNeurona,
  obtenerNeuronasPorCategoria,
  obtenerNeuronasCriticas,
  obtenerEstadisticasGenerales,
  EstadoNeurona,
  CategoriaSalud,
} from "../salud-neuronas";

function neurona(parcial: Partial<EstadoNeurona> & { id: string }): EstadoNeurona {
  return {
    salud_global: 70,
    cpu_pct: 20,
    memoria_pct: 30,
    tareas_en_cola: 2,
    latencia_ms: 100,
    ...parcial,
  };
}

describe("clasificarNeurona", () => {
  it("clasifica como óptima cuando salud_global > 80", () => {
    expect(clasificarNeurona(85)).toBe("optima");
    expect(clasificarNeurona(100)).toBe("optima");
    expect(clasificarNeurona(81)).toBe("optima");
  });

  it("clasifica como saludable cuando 60 < salud_global <= 80", () => {
    expect(clasificarNeurona(80)).toBe("saludable");
    expect(clasificarNeurona(70)).toBe("saludable");
    expect(clasificarNeurona(61)).toBe("saludable");
  });

  it("clasifica como advertencia cuando 40 < salud_global <= 60", () => {
    expect(clasificarNeurona(60)).toBe("advertencia");
    expect(clasificarNeurona(50)).toBe("advertencia");
    expect(clasificarNeurona(41)).toBe("advertencia");
  });

  it("clasifica como crítica cuando salud_global <= 40", () => {
    expect(clasificarNeurona(40)).toBe("critica");
    expect(clasificarNeurona(30)).toBe("critica");
    expect(clasificarNeurona(0)).toBe("critica");
  });
});

describe("obtenerNeuronasPorCategoria", () => {
  it("agrupa neuronas en las cuatro categorías", () => {
    const neuronas = [
      neurona({ id: "optima-1", salud_global: 90 }),
      neurona({ id: "optima-2", salud_global: 95 }),
      neurona({ id: "saludable-1", salud_global: 75 }),
      neurona({ id: "advertencia-1", salud_global: 55 }),
      neurona({ id: "critica-1", salud_global: 30 }),
      neurona({ id: "critica-2", salud_global: 10 }),
    ];

    const resultado = obtenerNeuronasPorCategoria(neuronas);

    expect(resultado.optima).toHaveLength(2);
    expect(resultado.saludable).toHaveLength(1);
    expect(resultado.advertencia).toHaveLength(1);
    expect(resultado.critica).toHaveLength(2);

    expect(resultado.optima.map((n) => n.id)).toEqual(["optima-1", "optima-2"]);
    expect(resultado.saludable.map((n) => n.id)).toEqual(["saludable-1"]);
    expect(resultado.advertencia.map((n) => n.id)).toEqual(["advertencia-1"]);
    expect(resultado.critica.map((n) => n.id)).toEqual(["critica-1", "critica-2"]);
  });

  it("devuelve arrays vacíos si no hay neuronas", () => {
    const resultado = obtenerNeuronasPorCategoria([]);

    expect(resultado.optima).toHaveLength(0);
    expect(resultado.saludable).toHaveLength(0);
    expect(resultado.advertencia).toHaveLength(0);
    expect(resultado.critica).toHaveLength(0);
  });

  it("cada neurona resultante incluye su categoría", () => {
    const neuronas = [neurona({ id: "n1", salud_global: 85 })];
    const resultado = obtenerNeuronasPorCategoria(neuronas);

    expect(resultado.optima[0].categoria).toBe("optima");
    expect(resultado.optima[0].id).toBe("n1");
  });
});

describe("obtenerNeuronasCriticas", () => {
  it("devuelve solo las neuronas con salud_global <= 40", () => {
    const neuronas = [
      neurona({ id: "n1", salud_global: 90 }),
      neurona({ id: "n2", salud_global: 35 }),
      neurona({ id: "n3", salud_global: 40 }),
      neurona({ id: "n4", salud_global: 60 }),
    ];

    const criticas = obtenerNeuronasCriticas(neuronas);

    expect(criticas).toHaveLength(2);
    expect(criticas.map((n) => n.id)).toEqual(["n2", "n3"]);
    expect(criticas.every((n) => n.categoria === "critica")).toBe(true);
  });

  it("devuelve array vacío si no hay neuronas críticas", () => {
    const neuronas = [
      neurona({ id: "n1", salud_global: 85 }),
      neurona({ id: "n2", salud_global: 70 }),
    ];

    expect(obtenerNeuronasCriticas(neuronas)).toHaveLength(0);
  });
});

describe("obtenerEstadisticasGenerales", () => {
  it("calcula totales y porcentajes correctamente", () => {
    const neuronas = [
      neurona({ id: "n1", salud_global: 90 }), // óptima
      neurona({ id: "n2", salud_global: 85 }), // óptima
      neurona({ id: "n3", salud_global: 75 }), // saludable
      neurona({ id: "n4", salud_global: 55 }), // advertencia
      neurona({ id: "n5", salud_global: 30 }), // crítica
      neurona({ id: "n6", salud_global: 20 }), // crítica
    ];

    const stats = obtenerEstadisticasGenerales(neuronas);

    expect(stats.total).toBe(6);
    expect(stats.por_categoria.optima).toBe(2);
    expect(stats.por_categoria.saludable).toBe(1);
    expect(stats.por_categoria.advertencia).toBe(1);
    expect(stats.por_categoria.critica).toBe(2);
    expect(stats.porcentaje_criticas).toBe(33); // 2/6 * 100 = 33.33 -> redondeado
    expect(stats.porcentaje_sanas).toBe(50); // 3/6 * 100 = 50
  });

  it("porcentajes son 0 cuando no hay neuronas", () => {
    const stats = obtenerEstadisticasGenerales([]);

    expect(stats.total).toBe(0);
    expect(stats.porcentaje_criticas).toBe(0);
    expect(stats.porcentaje_sanas).toBe(0);
    expect(stats.por_categoria.optima).toBe(0);
    expect(stats.por_categoria.saludable).toBe(0);
    expect(stats.por_categoria.advertencia).toBe(0);
    expect(stats.por_categoria.critica).toBe(0);
  });

  it("porcentaje_sanas cuenta óptimas + saludables", () => {
    const neuronas = [
      neurona({ id: "n1", salud_global: 95 }), // óptima
      neurona({ id: "n2", salud_global: 65 }), // saludable
      neurona({ id: "n3", salud_global: 45 }), // advertencia
      neurona({ id: "n4", salud_global: 35 }), // crítica
    ];

    const stats = obtenerEstadisticasGenerales(neuronas);

    expect(stats.porcentaje_sanas).toBe(50); // 2/4 = 50%
    expect(stats.porcentaje_criticas).toBe(25); // 1/4 = 25%
  });
});
