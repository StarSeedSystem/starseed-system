import { describe, it, expect } from "vitest";
import {
  asignarTareas,
  calcularCargaTareas,
  calcularSalud,
  EstadoNeurona,
} from "../balance-carga";

function neurona(parcial: Partial<EstadoNeurona> & { id: string }): EstadoNeurona {
  return {
    cpu_pct: 10,
    memoria_pct: 10,
    tareas_en_cola: 0,
    latencia_ms: 100,
    capacidad_max_tareas: 10,
    ...parcial,
  };
}

describe("asignarTareas · reparto balanceado", () => {
  it("distribuye las tareas nuevas de forma equilibrada entre neuronas sanas", () => {
    const neuronas = [
      neurona({ id: "n1" }),
      neurona({ id: "n2" }),
      neurona({ id: "n3" }),
    ];

    const resultado = asignarTareas(neuronas, 6);

    expect(resultado.tareas_asignadas).toHaveLength(6);

    const conteo = new Map<string, number>();
    for (const asignada of resultado.tareas_asignadas) {
      conteo.set(asignada.neurona_id, (conteo.get(asignada.neurona_id) ?? 0) + 1);
    }
    expect(conteo.get("n1")).toBe(2);
    expect(conteo.get("n2")).toBe(2);
    expect(conteo.get("n3")).toBe(2);
  });

  it("no asigna tareas a neuronas con salud_global por debajo del umbral", () => {
    const enferma = neurona({
      id: "enferma",
      cpu_pct: 95,
      memoria_pct: 95,
      latencia_ms: 2000,
      tareas_en_cola: 10,
    });

    const resultado = asignarTareas([enferma], 3);

    expect(resultado.tareas_asignadas).toHaveLength(0);
  });
});

describe("asignarTareas · neuronas sobrecargadas", () => {
  it("detecta una neurona cuya carga de tareas alcanza el umbral de sobrecarga", () => {
    const saturada = neurona({ id: "saturada", tareas_en_cola: 9 });

    expect(calcularCargaTareas(saturada)).toBeGreaterThanOrEqual(90);

    const resultado = asignarTareas([saturada], 0);

    expect(resultado.neuronas_sobrecargadas.map((n) => n.id)).toContain("saturada");
    const sobre = resultado.neuronas_sobrecargadas.find((n) => n.id === "saturada");
    expect(sobre?.carga_tareas_pct).toBeGreaterThanOrEqual(90);
  });

  it("no marca como sobrecargada una neurona con carga holgada", () => {
    const holgada = neurona({ id: "holgada", tareas_en_cola: 2 });

    const resultado = asignarTareas([holgada], 0);

    expect(resultado.neuronas_sobrecargadas).toHaveLength(0);
  });
});

describe("asignarTareas · pool de recuperación", () => {
  it("reasigna al pool las tareas de neuronas con salud_global por debajo de 40", () => {
    const enferma = neurona({
      id: "enferma",
      cpu_pct: 100,
      memoria_pct: 100,
      latencia_ms: 2000,
      tareas_en_cola: 6,
    });

    expect(calcularSalud(enferma)).toBeLessThan(40);

    const resultado = asignarTareas([enferma], 0);

    expect(resultado.tareas_reasignadas).toHaveLength(1);
    expect(resultado.tareas_reasignadas[0]).toMatchObject({
      neurona_id: "enferma",
      tareas: 6,
    });
    expect(resultado.tareas_reasignadas[0].motivo).toContain("recuperación");
  });

  it("no reasigna tareas de neuronas sanas", () => {
    const sana = neurona({ id: "sana", tareas_en_cola: 3 });
    const resultado = asignarTareas([sana], 0);

    expect(resultado.tareas_reasignadas).toHaveLength(0);
  });
});
