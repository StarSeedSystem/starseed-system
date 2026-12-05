import { describe, expect, it } from "vitest";
import {
  monitorearLatenciaEnjambre,
  type ConexionEnjambre,
  type ResultadoMonitoreo,
} from "../monitoreo-latencia";

describe("monitorearLatenciaEnjambre", () => {
  it("detecta conexiones saludables cuando todas están activas y bajo umbral", () => {
    const conexiones: ConexionEnjambre[] = [
      { latencia_actual_ms: 50, umbral_alerta_ms: 100, estado: "activo" },
      { latencia_actual_ms: 75, umbral_alerta_ms: 100, estado: "activo" },
      { latencia_actual_ms: 30, umbral_alerta_ms: 100, estado: "activo" },
    ];

    const resultado = monitorearLatenciaEnjambre(conexiones);

    expect(resultado.conexiones_activas).toBe(3);
    expect(resultado.latencia_promedio_ms).toBe(52);
    expect(resultado.conexiones_alta_latencia).toBe(0);
    expect(resultado.alertas_activas).toBe(0);
    expect(resultado.estado_general).toBe("saludable");
  });

  it("detecta conexiones con alta latencia y genera alertas", () => {
    const conexiones: ConexionEnjambre[] = [
      { latencia_actual_ms: 150, umbral_alerta_ms: 100, estado: "activo" },
      { latencia_actual_ms: 80, umbral_alerta_ms: 100, estado: "activo" },
      { latencia_actual_ms: 200, umbral_alerta_ms: 150, estado: "activo" },
    ];

    const resultado = monitorearLatenciaEnjambre(conexiones);

    expect(resultado.conexiones_activas).toBe(3);
    expect(resultado.latencia_promedio_ms).toBe(143);
    expect(resultado.conexiones_alta_latencia).toBe(2);
    expect(resultado.alertas_activas).toBe(2);
    expect(resultado.estado_general).toBe("degradado");
  });

  it("maneja lista vacía devolviendo estado sin_conexiones", () => {
    const resultado = monitorearLatenciaEnjambre([]);

    expect(resultado.conexiones_activas).toBe(0);
    expect(resultado.latencia_promedio_ms).toBe(0);
    expect(resultado.conexiones_alta_latencia).toBe(0);
    expect(resultado.alertas_activas).toBe(0);
    expect(resultado.estado_general).toBe("sin_conexiones");
  });

  it("calcula correctamente el promedio de latencia", () => {
    const conexiones: ConexionEnjambre[] = [
      { latencia_actual_ms: 10, umbral_alerta_ms: 50, estado: "activo" },
      { latencia_actual_ms: 20, umbral_alerta_ms: 50, estado: "activo" },
      { latencia_actual_ms: 30, umbral_alerta_ms: 50, estado: "activo" },
      { latencia_actual_ms: 40, umbral_alerta_ms: 50, estado: "activo" },
    ];

    const resultado = monitorearLatenciaEnjambre(conexiones);

    expect(resultado.latencia_promedio_ms).toBe(25);
  });

  it("detecta estado critico cuando todas las conexiones activas tienen alta latencia", () => {
    const conexiones: ConexionEnjambre[] = [
      { latencia_actual_ms: 200, umbral_alerta_ms: 100, estado: "activo" },
      { latencia_actual_ms: 150, umbral_alerta_ms: 100, estado: "activo" },
    ];

    const resultado = monitorearLatenciaEnjambre(conexiones);

    expect(resultado.conexiones_activas).toBe(2);
    expect(resultado.conexiones_alta_latencia).toBe(2);
    expect(resultado.alertas_activas).toBe(2);
    expect(resultado.estado_general).toBe("critico");
  });

  it("ignora conexiones inactivas en el cálculo", () => {
    const conexiones: ConexionEnjambre[] = [
      { latencia_actual_ms: 50, umbral_alerta_ms: 100, estado: "activo" },
      { latencia_actual_ms: 200, umbral_alerta_ms: 100, estado: "inactivo" },
      { latencia_actual_ms: 75, umbral_alerta_ms: 100, estado: "activo" },
    ];

    const resultado = monitorearLatenciaEnjambre(conexiones);

    expect(resultado.conexiones_activas).toBe(2);
    expect(resultado.latencia_promedio_ms).toBe(63);
    expect(resultado.conexiones_alta_latencia).toBe(0);
    expect(resultado.estado_general).toBe("saludable");
  });
});