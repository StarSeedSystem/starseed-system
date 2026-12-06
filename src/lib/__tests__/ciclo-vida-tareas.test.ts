import { describe, it, expect } from "vitest";
import { validarCicloVida } from "../ciclo-vida-tareas";

describe("validarCicloVida", () => {
  it("debe detectar tareas completas correctamente", () => {
    const tareas = [
      { id: "1", estado: "completada", cola_id: "c1", creado_en: "2026-01-01", actualizado_en: "2026-01-02", duracion_ms: 1000 },
      { id: "2", estado: "en_progreso", cola_id: "c1", creado_en: "2026-01-01", actualizado_en: "2026-01-02", duracion_ms: 500 },
      { id: "3", estado: "completada", cola_id: "c2", creado_en: "2026-01-01", actualizado_en: "2026-01-03", duracion_ms: 2000 },
    ];

    const resultado = validarCicloVida(tareas);

    expect(resultado.tareas_completadas).toBe(2);
    expect(resultado.tareas_activas).toBe(1);
  });

  it("debe detectar tareas fallidas correctamente", () => {
    const tareas = [
      { id: "1", estado: "fallida", cola_id: "c1", creado_en: "2026-01-01", actualizado_en: "2026-01-02", duracion_ms: 1000 },
      { id: "2", estado: "fallida", cola_id: "c1", creado_en: "2026-01-01", actualizado_en: "2026-01-02", duracion_ms: 500 },
      { id: "3", estado: "completada", cola_id: "c2", creado_en: "2026-01-01", actualizado_en: "2026-01-03", duracion_ms: 2000 },
    ];

    const resultado = validarCicloVida(tareas);

    expect(resultado.tareas_fallidas).toBe(2);
    expect(resultado.salud_ciclo_vida).toBe(1 / 3);
  });

  it("debe manejar lista vacía correctamente", () => {
    const resultado = validarCicloVida([]);

    expect(resultado.tareas_totales).toBe(0);
    expect(resultado.duracion_promedio_ms).toBe(0);
    expect(resultado.salud_ciclo_vida).toBe(1);
    expect(resultado.tareas_activas).toBe(0);
    expect(resultado.tareas_completadas).toBe(0);
    expect(resultado.tareas_fallidas).toBe(0);
    expect(resultado.tareas_canceladas).toBe(0);
  });

  it("debe calcular duración promedio correctamente", () => {
    const tareas = [
      { id: "1", estado: "completada", cola_id: "c1", creado_en: "2026-01-01", actualizado_en: "2026-01-02", duracion_ms: 1000 },
      { id: "2", estado: "completada", cola_id: "c1", creado_en: "2026-01-01", actualizado_en: "2026-01-02", duracion_ms: 2000 },
      { id: "3", estado: "completada", cola_id: "c1", creado_en: "2026-01-01", actualizado_en: "2026-01-02", duracion_ms: 3000 },
    ];

    const resultado = validarCicloVida(tareas);

    expect(resultado.duracion_promedio_ms).toBe(2000);
  });

  it("debe contar tareas por estado correctamente", () => {
    const tareas = [
      { id: "1", estado: "creada", cola_id: "c1", creado_en: "2026-01-01", actualizado_en: "2026-01-02", duracion_ms: 1000 },
      { id: "2", estado: "en_progreso", cola_id: "c1", creado_en: "2026-01-01", actualizado_en: "2026-01-02", duracion_ms: 500 },
      { id: "3", estado: "completada", cola_id: "c2", creado_en: "2026-01-01", actualizado_en: "2026-01-03", duracion_ms: 2000 },
      { id: "4", estado: "fallida", cola_id: "c2", creado_en: "2026-01-01", actualizado_en: "2026-01-03", duracion_ms: 1500 },
      { id: "5", estado: "cancelada", cola_id: "c3", creado_en: "2026-01-01", actualizado_en: "2026-01-03", duracion_ms: 800 },
      { id: "6", estado: "creada", cola_id: "c3", creado_en: "2026-01-01", actualizado_en: "2026-01-03", duracion_ms: 600 },
    ];

    const resultado = validarCicloVida(tareas);

    expect(resultado.tareas_por_estado.creada).toBe(2);
    expect(resultado.tareas_por_estado.en_progreso).toBe(1);
    expect(resultado.tareas_por_estado.completada).toBe(1);
    expect(resultado.tareas_por_estado.fallida).toBe(1);
    expect(resultado.tareas_por_estado.cancelada).toBe(1);
  });

  it("debe calcular tareas activas correctamente", () => {
    const tareas = [
      { id: "1", estado: "creada", cola_id: "c1", creado_en: "2026-01-01", actualizado_en: "2026-01-02", duracion_ms: 1000 },
      { id: "2", estado: "en_progreso", cola_id: "c1", creado_en: "2026-01-01", actualizado_en: "2026-01-02", duracion_ms: 500 },
      { id: "3", estado: "completada", cola_id: "c2", creado_en: "2026-01-01", actualizado_en: "2026-01-03", duracion_ms: 2000 },
      { id: "4", estado: "fallida", cola_id: "c2", creado_en: "2026-01-01", actualizado_en: "2026-01-03", duracion_ms: 1500 },
      { id: "5", estado: "cancelada", cola_id: "c3", creado_en: "2026-01-01", actualizado_en: "2026-01-03", duracion_ms: 800 },
    ];

    const resultado = validarCicloVida(tareas);

    expect(resultado.tareas_activas).toBe(2);
  });

  it("debe calcular salud del ciclo de vida correctamente", () => {
    const tareas = [
      { id: "1", estado: "completada", cola_id: "c1", creado_en: "2026-01-01", actualizado_en: "2026-01-02", duracion_ms: 1000 },
      { id: "2", estado: "completada", cola_id: "c1", creado_en: "2026-01-01", actualizado_en: "2026-01-02", duracion_ms: 500 },
      { id: "3", estado: "fallida", cola_id: "c2", creado_en: "2026-01-01", actualizado_en: "2026-01-03", duracion_ms: 1500 },
      { id: "4", estado: "cancelada", cola_id: "c3", creado_en: "2026-01-01", actualizado_en: "2026-01-03", duracion_ms: 800 },
    ];

    const resultado = validarCicloVida(tareas);

    expect(resultado.salud_ciclo_vida).toBe(0.5);
  });
});