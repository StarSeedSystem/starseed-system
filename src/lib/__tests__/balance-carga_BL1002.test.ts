import { describe, it, expect } from "vitest";
import { distribuyeCarga, Neurona, MensajeCritico, ResultadoEntrega } from "../../../starseed_memory_root/pruebas/balance-carga_BL1002";

describe("distribuyeCarga", () => {
  const neuronas: Neurona[] = [
    { id: "neurona-1", capacidad: 10, disponible: true },
    { id: "neurona-2", capacidad: 5, disponible: true },
    { id: "neurona-3", capacidad: 8, disponible: true },
  ];

  const mensaje: MensajeCritico = {
    id: "msg-001",
    contenido: "Mensaje crítico de prueba",
    prioridad: "alta",
  };

  it("debe devolver un objeto con los campos esperados", () => {
    const resultado = distribuyeCarga(mensaje, neuronas);

    expect(resultado).toHaveProperty("mensaje_id");
    expect(resultado).toHaveProperty("neurona_asignada");
    expect(resultado).toHaveProperty("intentos");
    expect(resultado).toHaveProperty("tiempo_entrega_ms");
    expect(resultado).toHaveProperty("exitoso");
    expect(resultado).toHaveProperty("ruta_completa");
  });

  it("debe tener exitoso como booleano", () => {
    const resultado = distribuyeCarga(mensaje, neuronas);

    expect(typeof resultado.exitoso).toBe("boolean");
  });

  it("debe asignar una neurona disponible", () => {
    const resultado = distribuyeCarga(mensaje, neuronas);

    expect(neuronas.map(n => n.id)).toContain(resultado.neurona_asignada);
  });

  it("debe tener intentos mayor o igual a 1", () => {
    const resultado = distribuyeCarga(mensaje, neuronas);

    expect(resultado.intentos).toBeGreaterThanOrEqual(1);
  });

  it("debe tener tiempo_entrega_ms como número positivo", () => {
    const resultado = distribuyeCarga(mensaje, neuronas);

    expect(typeof resultado.tiempo_entrega_ms).toBe("number");
    expect(resultado.tiempo_entrega_ms).toBeGreaterThanOrEqual(0);
  });

  it("debe tener ruta_completa como array", () => {
    const resultado = distribuyeCarga(mensaje, neuronas);

    expect(Array.isArray(resultado.ruta_completa)).toBe(true);
  });

  it("debe reintentar en otra neurona si la primera falla", () => {
    const neuronasConFallo: Neurona[] = [
      { id: "neurona-falla", capacidad: 10, disponible: false },
      { id: "neurona-ok", capacidad: 5, disponible: true },
    ];

    const resultado = distribuyeCarga(mensaje, neuronasConFallo);

    expect(resultado.neurona_asignada).toBe("neurona-ok");
    expect(resultado.intentos).toBeGreaterThanOrEqual(2);
    expect(resultado.ruta_completa).toContain("neurona-falla");
    expect(resultado.ruta_completa).toContain("neurona-ok");
  });

  it("debe usar round-robin ponderado por capacidad", () => {
    const resultados: string[] = [];
    for (let i = 0; i < 20; i++) {
      const resultado = distribuyeCarga({ ...mensaje, id: `msg-${i}` }, neuronas);
      resultados.push(resultado.neurona_asignada);
    }

    const conteo = resultados.reduce((acc, id) => {
      acc[id] = (acc[id] || 0) + 1;
      return acc;
    }, {} as Record<string, number>);

    expect(conteo["neurona-1"]).toBeGreaterThan(conteo["neurona-2"]);
    expect(conteo["neurona-3"]).toBeGreaterThan(conteo["neurona-2"]);
  });
});