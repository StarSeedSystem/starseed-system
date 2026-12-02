import { describe, it, expect } from "vitest";
import { equilibraCarga } from "../equilibrio-carga-EQ1002";

describe("equilibraCarga", () => {
  it("devuelve un objeto con todos los campos esperados", () => {
    const resultado = equilibraCarga({
      colas: [
        { id: "cola-1", peso: 40 },
        { id: "cola-2", peso: 30 },
        { id: "cola-3", peso: 20 },
        { id: "cola-4", peso: 10 },
      ],
      tareasTotales: 200,
    });

    expect(resultado).toHaveProperty("tareas_totales");
    expect(resultado).toHaveProperty("reparto_teorico");
    expect(resultado).toHaveProperty("reparto_real");
    expect(resultado).toHaveProperty("desviacion_maxima_pct");
    expect(resultado).toHaveProperty("cola_bloqueada");
    expect(resultado).toHaveProperty("tareas_redirigidas");
    expect(resultado).toHaveProperty("equilibrio_ok");
  });

  it("reparte las tareas según el peso teórico con desviación ≤ 5%", () => {
    const resultado = equilibraCarga({
      colas: [
        { id: "cola-1", peso: 40 },
        { id: "cola-2", peso: 30 },
        { id: "cola-3", peso: 20 },
        { id: "cola-4", peso: 10 },
      ],
      tareasTotales: 200,
    });

    expect(resultado.desviacion_maxima_pct).toBeLessThanOrEqual(5);
    expect(resultado.tareas_totales).toBe(200);
  });

  it("redirige tareas de cola bloqueada manteniendo proporción y equilibrio_ok es true", () => {
    const resultado = equilibraCarga({
      colas: [
        { id: "cola-1", peso: 40 },
        { id: "cola-2", peso: 30 },
        { id: "cola-3", peso: 20 },
        { id: "cola-4", peso: 10 },
      ],
      tareasTotales: 200,
      colaBloqueada: "cola-2",
    });

    expect(resultado.cola_bloqueada).toBe("cola-2");
    expect(resultado.tareas_redirigidas).toBeGreaterThan(0);
    expect(resultado.equilibrio_ok).toBe(true);
    expect(resultado.desviacion_maxima_pct).toBeLessThanOrEqual(5);
  });
});