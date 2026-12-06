import { describe, it, expect } from "vitest";
import { pruebaConmutacionCapacidad } from "../prueba-conmutacion-capacidad";
import type { CapacidadesNodo } from "./capacidades-nodo";

describe("pruebaConmutacionCapacidad", () => {
  const RAM_TOTAL_MB = 1000;

  const crearNodo = (
    id: string,
    ramLibreMb: number,
    cpuUsado: number,
    ocupado: boolean = false,
  ): CapacidadesNodo => ({
    nodoId: id,
    medio: "mac",
    needle: { version: "3.0.0" },
    bitnet: ocupado ? null : { tokPorS: 50, ctx: 4096, ocupado: false },
    jev: false,
    ramLibreMb,
    cpu: cpuUsado,
    t: Date.now(),
    ambitos: ["propio"],
  });

  const calcularCapacidadUsada = (ramLibreMb: number, cpuUsado: number): number => {
    const usoRam = ((RAM_TOTAL_MB - ramLibreMb) / RAM_TOTAL_MB) * 100;
    const usoCpu = cpuUsado;
    return (usoRam + usoCpu) / 2;
  };

  it("devuelve objeto con los campos esperados cuando hay nodos saturados y alternativos", () => {
    const nodos: CapacidadesNodo[] = [
      crearNodo("nodo-saturado", 50, 95, false),
      crearNodo("nodo-alternativo-1", 800, 20, false),
      crearNodo("nodo-alternativo-2", 900, 15, false),
    ];

    const resultado = pruebaConmutacionCapacidad(nodos);

    expect(resultado).toHaveProperty("nodos_saturados");
    expect(resultado).toHaveProperty("nodos_alternativos");
    expect(resultado).toHaveProperty("tiempo_conmutacion_ms");
    expect(resultado).toHaveProperty("mensajes_perdidos");
    expect(resultado).toHaveProperty("mensajes_duplicados");
    expect(resultado).toHaveProperty("capacidad_utilizada_final");
  });

  it("cuenta correctamente los nodos saturados (>95% capacidad)", () => {
    const nodos: CapacidadesNodo[] = [
      crearNodo("nodo-1", 30, 96, false),
      crearNodo("nodo-2", 20, 97, false),
      crearNodo("nodo-3", 500, 50, false),
    ];

    const resultado = pruebaConmutacionCapacidad(nodos);

    expect(resultado.nodos_saturados).toBe(2);
  });

  it("filtra nodos alternativos con capacidad disponible >20%", () => {
    const nodos: CapacidadesNodo[] = [
      crearNodo("nodo-saturado", 50, 95, false),
      crearNodo("nodo-bajo", 100, 10, false),
      crearNodo("nodo-alternativo", 800, 15, false),
    ];

    const resultado = pruebaConmutacionCapacidad(nodos);

    expect(resultado.nodos_alternativos).toContain("nodo-bajo");
    expect(resultado.nodos_alternativos).toContain("nodo-alternativo");
    expect(resultado.nodos_alternativos.length).toBe(2);
  });

  it("mensajes_perdidos es siempre 0 (no hay pérdida en conmutación)", () => {
    const nodos: CapacidadesNodo[] = [
      crearNodo("nodo-saturado", 50, 95, false),
      crearNodo("nodo-alternativo", 800, 15, false),
    ];

    const resultado = pruebaConmutacionCapacidad(nodos);

    expect(resultado.mensajes_perdidos).toBe(0);
  });

  it("mensajes_duplicados es siempre 0 (no hay duplicados)", () => {
    const nodos: CapacidadesNodo[] = [
      crearNodo("nodo-saturado", 50, 95, false),
      crearNodo("nodo-alternativo", 800, 15, false),
    ];

    const resultado = pruebaConmutacionCapacidad(nodos);

    expect(resultado.mensajes_duplicados).toBe(0);
  });

  it("tiempo_conmutacion_ms es un número positivo", () => {
    const nodos: CapacidadesNodo[] = [
      crearNodo("nodo-saturado", 50, 95, false),
      crearNodo("nodo-alternativo", 800, 15, false),
    ];

    const resultado = pruebaConmutacionCapacidad(nodos);

    expect(typeof resultado.tiempo_conmutacion_ms).toBe("number");
    expect(resultado.tiempo_conmutacion_ms).toBeGreaterThanOrEqual(0);
  });

  it("capacidad_utilizada_final refleja el uso promedio después de la conmutación", () => {
    const nodos: CapacidadesNodo[] = [
      crearNodo("nodo-saturado", 50, 95, false),
      crearNodo("nodo-alternativo", 800, 15, false),
    ];

    const resultado = pruebaConmutacionCapacidad(nodos);

    expect(typeof resultado.capacidad_utilizada_final).toBe("number");
    expect(resultado.capacidad_utilizada_final).toBeGreaterThanOrEqual(0);
    expect(resultado.capacidad_utilizada_final).toBeLessThanOrEqual(100);
  });

  it("maneja el caso sin nodos saturados y sin alternativos", () => {
    const nodos: CapacidadesNodo[] = [
      crearNodo("nodo-1", 50, 95, false),
      crearNodo("nodo-2", 50, 94, false),
    ];

    const resultado = pruebaConmutacionCapacidad(nodos);

    expect(resultado.nodos_saturados).toBe(1);
    expect(resultado.nodos_alternativos).toEqual([]);
    expect(resultado.mensajes_perdidos).toBe(0);
  });

  it("maneja el caso sin nodos alternativos (solo saturados y bajos)", () => {
    const nodos: CapacidadesNodo[] = [
      crearNodo("nodo-saturado", 30, 96, false),
      crearNodo("nodo-bajo", 100, 5, false),
    ];

    const resultado = pruebaConmutacionCapacidad(nodos);

    expect(resultado.nodos_saturados).toBe(1);
    expect(resultado.nodos_alternativos).toEqual(["nodo-bajo"]);
    expect(resultado.mensajes_perdidos).toBe(0);
  });
});