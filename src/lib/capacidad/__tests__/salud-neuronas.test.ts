import { describe, it, expect } from "vitest";
import {
  clasificarNeurona,
  obtenerEstadisticasGenerales,
  obtenerNeuronasPorCategoria,
  obtenerNeuronasCriticas,
  type EstadoNeuronaSalud,
  type CategoriaSalud,
  type EstadisticasGenerales,
} from "../salud-neuronas";

function neurona(parcial: Partial<EstadoNeuronaSalud> & { id: string }): EstadoNeuronaSalud {
  return {
    id: parcial.id,
    salud_global: parcial.salud_global ?? 50,
    cpu_pct: parcial.cpu_pct ?? 10,
    memoria_pct: parcial.memoria_pct ?? 10,
    tareas_en_cola: parcial.tareas_en_cola ?? 0,
    latencia_ms: parcial.latencia_ms ?? 100,
  };
}

describe("clasificarNeurona · categorías por salud_global", () => {
  it("clasifica como óptima cuando salud_global > 80", () => {
    const n = neurona({ id: "n1", salud_global: 85 });
    expect(clasificarNeurona(n)).toBe("óptima");
  });

  it("clasifica como saludable cuando 60 < salud_global <= 80", () => {
    const n = neurona({ id: "n2", salud_global: 70 });
    expect(clasificarNeurona(n)).toBe("saludable");
    const n2 = neurona({ id: "n3", salud_global: 80 });
    expect(clasificarNeurona(n2)).toBe("saludable");
  });

  it("clasifica como advertencia cuando 40 < salud_global <= 60", () => {
    const n = neurona({ id: "n4", salud_global: 50 });
    expect(clasificarNeurona(n)).toBe("advertencia");
    const n2 = neurona({ id: "n5", salud_global: 60 });
    expect(clasificarNeurona(n2)).toBe("advertencia");
  });

  it("clasifica como crítica cuando salud_global <= 40", () => {
    const n = neurona({ id: "n6", salud_global: 30 });
    expect(clasificarNeurona(n)).toBe("crítica");
    const n2 = neurona({ id: "n7", salud_global: 40 });
    expect(clasificarNeurona(n2)).toBe("crítica");
    const n3 = neurona({ id: "n8", salud_global: 0 });
    expect(clasificarNeurona(n3)).toBe("crítica");
  });
});

describe("obtenerEstadisticasGenerales · porcentajes y conteos", () => {
  it("calcula porcentajes de neuronas críticas y sanas", () => {
    const neuronas = [
      neurona({ id: "n1", salud_global: 90 }), // óptima
      neurona({ id: "n2", salud_global: 75 }), // saludable
      neurona({ id: "n3", salud_global: 55 }), // advertencia
      neurona({ id: "n4", salud_global: 30 }), // crítica
      neurona({ id: "n5", salud_global: 20 }), // crítica
    ];

    const stats = obtenerEstadisticasGenerales(neuronas);

    expect(stats.total).toBe(5);
    expect(stats.porcentaje_criticas).toBe(40); // 2/5 = 40%
    expect(stats.porcentaje_sanas).toBe(40); // 2/5 = 40% (óptima + saludable)
    expect(stats.porcentaje_advertencia).toBe(20); // 1/5 = 20%
    expect(stats.conteo_por_categoria.óptima).toBe(1);
    expect(stats.conteo_por_categoria.saludable).toBe(1);
    expect(stats.conteo_por_categoria.advertencia).toBe(1);
    expect(stats.conteo_por_categoria.crítica).toBe(2);
  });

  it("maneja array vacío", () => {
    const stats = obtenerEstadisticasGenerales([]);
    expect(stats.total).toBe(0);
    expect(stats.porcentaje_criticas).toBe(0);
    expect(stats.porcentaje_sanas).toBe(0);
    expect(stats.porcentaje_advertencia).toBe(0);
  });

  it("calcula correctamente cuando todas son críticas", () => {
    const neuronas = [
      neurona({ id: "n1", salud_global: 10 }),
      neurona({ id: "n2", salud_global: 20 }),
    ];
    const stats = obtenerEstadisticasGenerales(neuronas);
    expect(stats.porcentaje_criticas).toBe(100);
    expect(stats.porcentaje_sanas).toBe(0);
  });

  it("calcula correctamente cuando todas son sanas", () => {
    const neuronas = [
      neurona({ id: "n1", salud_global: 90 }),
      neurona({ id: "n2", salud_global: 70 }),
    ];
    const stats = obtenerEstadisticasGenerales(neuronas);
    expect(stats.porcentaje_criticas).toBe(0);
    expect(stats.porcentaje_sanas).toBe(100);
  });
});

describe("obtenerNeuronasPorCategoria · filtro por categoría", () => {
  const neuronas = [
    neurona({ id: "optima", salud_global: 90 }),
    neurona({ id: "saludable", salud_global: 70 }),
    neurona({ id: "advertencia", salud_global: 50 }),
    neurona({ id: "critica", salud_global: 30 }),
  ];

  it("devuelve solo neuronas óptimas", () => {
    const resultado = obtenerNeuronasPorCategoria(neuronas, "óptima");
    expect(resultado).toHaveLength(1);
    expect(resultado[0].id).toBe("optima");
  });

  it("devuelve solo neuronas saludables", () => {
    const resultado = obtenerNeuronasPorCategoria(neuronas, "saludable");
    expect(resultado).toHaveLength(1);
    expect(resultado[0].id).toBe("saludable");
  });

  it("devuelve solo neuronas en advertencia", () => {
    const resultado = obtenerNeuronasPorCategoria(neuronas, "advertencia");
    expect(resultado).toHaveLength(1);
    expect(resultado[0].id).toBe("advertencia");
  });

  it("devuelve solo neuronas críticas", () => {
    const resultado = obtenerNeuronasPorCategoria(neuronas, "crítica");
    expect(resultado).toHaveLength(1);
    expect(resultado[0].id).toBe("critica");
  });

  it("devuelve array vacío para categoría sin neuronas", () => {
    const resultado = obtenerNeuronasPorCategoria([], "crítica");
    expect(resultado).toHaveLength(0);
  });
});

describe("obtenerNeuronasCriticas · acceso directo a neuronas críticas", () => {
  it("devuelve solo las neuronas con salud_global <= 40", () => {
    const neuronas = [
      neurona({ id: "n1", salud_global: 90 }),
      neurona({ id: "n2", salud_global: 30 }),
      neurona({ id: "n3", salud_global: 40 }),
      neurona({ id: "n4", salud_global: 50 }),
    ];

    const criticas = obtenerNeuronasCriticas(neuronas);

    expect(criticas).toHaveLength(2);
    expect(criticas.map((n) => n.id)).toEqual(["n2", "n3"]);
  });

  it("devuelve array vacío si no hay neuronas críticas", () => {
    const neuronas = [
      neurona({ id: "n1", salud_global: 90 }),
      neurona({ id: "n2", salud_global: 70 }),
    ];
    expect(obtenerNeuronasCriticas(neuronas)).toHaveLength(0);
  });

  it("devuelve array vacío para array vacío", () => {
    expect(obtenerNeuronasCriticas([])).toHaveLength(0);
  });
});

describe("exportación de funciones y tipos", () => {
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
});