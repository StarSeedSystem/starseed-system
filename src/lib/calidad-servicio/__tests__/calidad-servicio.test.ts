import { describe, expect, it } from "vitest";

import {
  calidadServicioAdaptativa,
  type NivelPrioridad,
  type Mensaje,
  type ResultadoCalidadServicio,
} from "../calidad-servicio";

describe("calidadServicioAdaptativa", () => {
  it("devuelve un objeto con los campos esperados", () => {
    const mensajes: Mensaje[] = [
      { id: "1", prioridad: "crítica", timestamp: Date.now(), payload: {} },
      { id: "2", prioridad: "alta", timestamp: Date.now(), payload: {} },
    ];
    const resultado = calidadServicioAdaptativa(mensajes, 90);

    expect(resultado).toHaveProperty("por_prioridad");
    expect(resultado).toHaveProperty("presupuesto_cpu_cumplido");
    expect(typeof resultado.presupuesto_cpu_cumplido).toBe("boolean");
  });

  it("procesa todos los mensajes críticos enviados", () => {
    const totalCriticos = 50;
    const mensajes: Mensaje[] = [
      ...Array.from({ length: totalCriticos }, (_, i) => ({
        id: `critico-${i}`,
        prioridad: "crítica" as NivelPrioridad,
        timestamp: Date.now() + i,
        payload: {},
      })),
      ...Array.from({ length: 100 }, (_, i) => ({
        id: `normal-${i}`,
        prioridad: "normal" as NivelPrioridad,
        timestamp: Date.now() + i,
        payload: {},
      })),
    ];

    const resultado = calidadServicioAdaptativa(mensajes, 90);

    const criticosProcesados = resultado.por_prioridad.crítica.procesados;
    expect(criticosProcesados).toBe(totalCriticos);
  });

  it("los mensajes críticos tienen latencia p99 menor a 50ms", () => {
    const mensajes: Mensaje[] = [
      ...Array.from({ length: 20 }, (_, i) => ({
        id: `critico-${i}`,
        prioridad: "crítica" as NivelPrioridad,
        timestamp: Date.now() + i,
        payload: {},
      })),
      ...Array.from({ length: 480 }, (_, i) => ({
        id: `baja-${i}`,
        prioridad: "baja" as NivelPrioridad,
        timestamp: Date.now() + i,
        payload: {},
      })),
    ];

    const resultado = calidadServicioAdaptativa(mensajes, 90);

    expect(resultado.por_prioridad.crítica.latencia_p99).toBeLessThan(50);
  });

  it("incluye los cuatro niveles de prioridad en el resultado", () => {
    const mensajes: Mensaje[] = [
      { id: "1", prioridad: "crítica", timestamp: Date.now(), payload: {} },
      { id: "2", prioridad: "alta", timestamp: Date.now(), payload: {} },
      { id: "3", prioridad: "normal", timestamp: Date.now(), payload: {} },
      { id: "4", prioridad: "baja", timestamp: Date.now(), payload: {} },
    ];

    const resultado = calidadServicioAdaptativa(mensajes, 90);

    expect(resultado.por_prioridad).toHaveProperty("crítica");
    expect(resultado.por_prioridad).toHaveProperty("alta");
    expect(resultado.por_prioridad).toHaveProperty("normal");
    expect(resultado.por_prioridad).toHaveProperty("baja");
  });

  it("cada nivel de prioridad tiene latencia_p50, latencia_p99, procesados y descartados", () => {
    const mensajes: Mensaje[] = [
      { id: "1", prioridad: "crítica", timestamp: Date.now(), payload: {} },
    ];

    const resultado = calidadServicioAdaptativa(mensajes, 90);

    const niveles = ["crítica", "alta", "normal", "baja"] as NivelPrioridad[];
    for (const nivel of niveles) {
      expect(resultado.por_prioridad[nivel]).toHaveProperty("latencia_p50");
      expect(resultado.por_prioridad[nivel]).toHaveProperty("latencia_p99");
      expect(resultado.por_prioridad[nivel]).toHaveProperty("procesados");
      expect(resultado.por_prioridad[nivel]).toHaveProperty("descartados");
      expect(typeof resultado.por_prioridad[nivel].latencia_p50).toBe("number");
      expect(typeof resultado.por_prioridad[nivel].latencia_p99).toBe("number");
      expect(typeof resultado.por_prioridad[nivel].procesados).toBe("number");
      expect(typeof resultado.por_prioridad[nivel].descartados).toBe("number");
    }
  });

  it("simula 500 mensajes mezclados bajo carga del 90%", () => {
    const mensajes: Mensaje[] = Array.from({ length: 500 }, (_, i) => {
      const prioridades: NivelPrioridad[] = ["crítica", "alta", "normal", "baja"];
      return {
        id: `msg-${i}`,
        prioridad: prioridades[i % 4],
        timestamp: Date.now() + i,
        payload: {},
      };
    });

    const resultado = calidadServicioAdaptativa(mensajes, 90);

    const totalProcesados = Object.values(resultado.por_prioridad).reduce(
      (acc, nivel) => acc + nivel.procesados,
      0
    );
    const totalDescartados = Object.values(resultado.por_prioridad).reduce(
      (acc, nivel) => acc + nivel.descartados,
      0
    );
    expect(totalProcesados + totalDescartados).toBe(500);
  });
});