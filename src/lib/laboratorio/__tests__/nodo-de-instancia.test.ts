import { describe, it, expect } from "vitest";
import { resolverNodoPorInstancia } from "../nodo-de-instancia";

describe("resolverNodoPorInstancia", () => {
  const nodos = [
    { id: "nodo-1", nombre: "Uno" },
    { id: "nodo-2", nombre: "Dos" },
  ];

  it("devuelve null cuando instanceId es undefined", () => {
    expect(resolverNodoPorInstancia(nodos, undefined)).toBeNull();
  });

  it("devuelve null cuando instanceId es null", () => {
    expect(resolverNodoPorInstancia(nodos, null)).toBeNull();
  });

  it("devuelve null cuando instanceId es negativo", () => {
    expect(resolverNodoPorInstancia(nodos, -1)).toBeNull();
  });

  it("devuelve null cuando instanceId está fuera de rango (>= length)", () => {
    expect(resolverNodoPorInstancia(nodos, 2)).toBeNull();
    expect(resolverNodoPorInstancia(nodos, 5)).toBeNull();
  });

  it("devuelve null cuando instanceId es NaN", () => {
    expect(resolverNodoPorInstancia(nodos, NaN)).toBeNull();
  });

  it("devuelve el nodo correcto cuando instanceId es válido", () => {
    expect(resolverNodoPorInstancia(nodos, 0)).toEqual(nodos[0]);
    expect(resolverNodoPorInstancia(nodos, 1)).toEqual(nodos[1]);
  });

  it("devuelve null con array vacío", () => {
    expect(resolverNodoPorInstancia([], 0)).toBeNull();
    expect(resolverNodoPorInstancia([], -1)).toBeNull();
  });
});
