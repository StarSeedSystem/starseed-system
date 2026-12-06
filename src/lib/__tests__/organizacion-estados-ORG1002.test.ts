import { describe, it, expect } from "vitest";
import {
  organizarEstados,
  detectarFallos,
  type Neurona,
  type ResultadoOrganizacion,
} from "../enjambre/organizacion-estados";

describe("organización de estados de neuronas", () => {
  const ahora = Date.now();

  function crearNeurona(
    id: string,
    estado: "activa" | "detenida",
    heartbeat: number,
    tokensProcesados = 0,
    colaMensajes = 0
  ): Neurona {
    return {
      id,
      estado,
      tokensProcesados,
      colaMensajes,
      ultimoHeartbeat: heartbeat,
    };
  }

  it("organizarEstados ordena por último heartbeat descendente", () => {
    const neuronas: Neurona[] = [
      crearNeurona("n-1", "activa", ahora - 1000),
      crearNeurona("n-2", "activa", ahora - 3000),
      crearNeurona("n-3", "activa", ahora - 500),
    ];

    const resultado = organizarEstados(neuronas);

    expect(resultado.neuronas_ordenadas[0].id).toBe("n-3");
    expect(resultado.neuronas_ordenadas[1].id).toBe("n-1");
    expect(resultado.neuronas_ordenadas[2].id).toBe("n-2");
  });

  it("detectarFallos identifica neuronas con heartbeat > 30s y estado detenida", () => {
    const neuronas: Neurona[] = [
      crearNeurona("n-1", "activa", ahora - 1000),
      crearNeurona("n-2", "detenida", ahora - 35000),
      crearNeurona("n-3", "detenida", ahora - 50000),
      crearNeurona("n-4", "activa", ahora - 40000),
    ];

    const resultado = detectarFallos(neuronas);

    expect(resultado.length).toBe(2);
    expect(resultado.map((n) => n.id).sort()).toEqual(["n-2", "n-3"]);
  });

  it("detectarFallos no marca como fallo neuronas activas aunque tengan heartbeat antiguo", () => {
    const neuronas: Neurona[] = [
      crearNeurona("n-1", "activa", ahora - 50000),
    ];

    const resultado = detectarFallos(neuronas);

    expect(resultado.length).toBe(0);
  });
});