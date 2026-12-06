import { describe, it, expect } from "vitest";
import {
  monitorearLatencia,
  analizarLatencia,
  evaluarLatencia,
  type ConexionEnjambre,
} from "../../../starseed_memory_root/pruebas/monitoreo-latencia-MTR1002";

const conexion = (
  latencia_actual_ms: number,
  umbral_alerta_ms: number,
  estado: "activo" | "inactivo" = "activo",
): ConexionEnjambre => ({ latencia_actual_ms, umbral_alerta_ms, estado });

describe("monitorearLatencia · conexiones saludables", () => {
  it("cuenta las activas y no marca alertas si nadie supera su umbral", () => {
    const resumen = monitorearLatencia([
      conexion(80, 300),
      conexion(120, 300),
      conexion(150, 200),
    ]);

    expect(resumen.conexiones_activas).toBe(3);
    expect(resumen.conexiones_alta_latencia).toBe(0);
    expect(resumen.alertas_activas).toBe(0);
    expect(resumen.estado_general).toBe("saludable");
  });
});

describe("monitorearLatencia · conexiones con latencia alta", () => {
  it("detecta las que superan su umbral y degrada cuando solo algunas alertan", () => {
    const resumen = monitorearLatencia([
      conexion(90, 300),
      conexion(600, 300),
      conexion(400, 250),
    ]);

    expect(resumen.conexiones_activas).toBe(3);
    expect(resumen.conexiones_alta_latencia).toBe(2);
    expect(resumen.alertas_activas).toBe(2);
    expect(resumen.estado_general).toBe("degradado");
  });

  it("marca crítico cuando todas las activas alertan", () => {
    const resumen = monitorearLatencia([conexion(500, 300), conexion(900, 400)]);

    expect(resumen.alertas_activas).toBe(2);
    expect(resumen.estado_general).toBe("crítico");
  });
});

describe("monitorearLatencia · lista vacía", () => {
  it("devuelve ceros, sin lanzar, y estado sin conexiones", () => {
    const resumen = monitorearLatencia([]);

    expect(resumen).toEqual({
      conexiones_activas: 0,
      latencia_promedio_ms: 0,
      conexiones_alta_latencia: 0,
      alertas_activas: 0,
      estado_general: "sin_conexiones",
    });
  });
});

describe("monitorearLatencia · cálculo del promedio", () => {
  it("promedia solo las conexiones activas", () => {
    const resumen = monitorearLatencia([
      conexion(100, 300),
      conexion(200, 300),
      conexion(9000, 300, "inactivo"),
    ]);

    expect(resumen.conexiones_activas).toBe(2);
    expect(resumen.latencia_promedio_ms).toBe(150);
  });

  it("redondea el promedio a dos decimales", () => {
    const resumen = monitorearLatencia([conexion(100, 300), conexion(100, 300), conexion(101, 300)]);

    expect(resumen.latencia_promedio_ms).toBe(100.33);
  });

  it("una conexión inactiva con latencia alta no genera alerta activa", () => {
    const resumen = monitorearLatencia([
      conexion(100, 300),
      conexion(999, 300, "inactivo"),
    ]);

    expect(resumen.conexiones_alta_latencia).toBe(1);
    expect(resumen.alertas_activas).toBe(0);
    expect(resumen.estado_general).toBe("saludable");
  });
});

describe("monitorearLatencia · alias exportados", () => {
  it("analizarLatencia y evaluarLatencia apuntan a la misma función", () => {
    expect(analizarLatencia).toBe(monitorearLatencia);
    expect(evaluarLatencia).toBe(monitorearLatencia);
  });
});
