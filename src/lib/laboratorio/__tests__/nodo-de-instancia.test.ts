import { describe, it, expect } from "vitest";
import { obtenerNodoPorInstanceId } from "../nodo-de-instancia";

describe("obtenerNodoPorInstanceId", () => {
  const nodos = [
    { id: "1", nombre: "Nodo 1" },
    { id: "2", nombre: "Nodo 2" },
    { id: "3", nombre: "Nodo 3" },
  ] as { id: string; nombre: string }[];

  it("debe retornar el nodo cuando el instanceId es válido", () => {
    const resultado = obtenerNodoPorInstanceId(1, nodos);
    expect(resultado).toBe(nodos[1]);
  });

  it("debe retornar null cuando instanceId es undefined", () => {
    const resultado = obtenerNodoPorInstanceId(undefined, nodos);
    expect(resultado).toBeNull();
  });

  it("debe retornar null cuando instanceId es null", () => {
    const resultado = obtenerNodoPorInstanceId(null as any, nodos);
    expect(resultado).toBeNull();
  });

  it("debe retornar null cuando instanceId es negativo", () => {
    const resultado = obtenerNodoPorInstanceId(-1, nodos);
    expect(resultado).toBeNull();
  });

  it("debe retornar null cuando instanceId está fuera de rango", () => {
    const resultado = obtenerNodoPorInstanceId(10, nodos);
    expect(resultado).toBeNull();
  });

  it("debe retornar null cuando instanceId es mayor que la longitud", () => {
    const resultado = obtenerNodoPorInstanceId(3, nodos);
    expect(resultado).toBeNull();
  });

  it("debe retornar el primer nodo cuando instanceId es 0", () => {
    const resultado = obtenerNodoPorInstanceId(0, nodos);
    expect(resultado).toBe(nodos[0]);
  });
});