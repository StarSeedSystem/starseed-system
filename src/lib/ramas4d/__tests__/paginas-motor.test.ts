import { describe, it, expect } from "vitest";
import type { Arista, Nodo } from "../modelo";
import { anadirNodo, crearGrafo } from "../modelo";
import {
  VISTAS_MOTOR,
  aristasConIndices,
  grafoDeFuente,
  vistaInicial,
} from "../paginas";

function nodo(id: string, tipo: Nodo["tipo"] = "tema"): Nodo {
  return {
    id,
    tipo,
    titulo: id,
    formato: "texto",
    ref: `/x/${id}`,
    alcance: "publico",
    dueno: "yo",
    capas: ["conocimiento"],
    t_creado: 1,
    t_actividad: 2,
    peso: 1,
    etiquetas: [],
  };
}

function arista(de: string, a: string, tipo = "cita"): Arista {
  return { de, a, tipo, t: 1, intensidad: 0.8 };
}

describe("páginas que pasan al motor de Ramas 4D", () => {
  it("abre en la vista del motor y deja la clásica en el selector", () => {
    expect(vistaInicial()).toBe("motor");
    expect(VISTAS_MOTOR.map((v) => v.id)).toEqual(["motor", "clasica"]);
    expect(VISTAS_MOTOR.find((v) => v.id === "clasica")?.rotulo).toBe("Vista clásica");
  });

  it("construye el grafo desde la lectura de una fuente y sus ramas «contiene»", () => {
    const grafo = grafoDeFuente(
      [nodo("cat:1", "carpeta"), nodo("tema:1"), nodo("tema:2")],
      [arista("cat:1", "tema:1", "contiene"), arista("tema:2", "cat:1")],
    );
    expect([...grafo.nodos.keys()]).toEqual(["cat:1", "tema:1", "tema:2"]);
    expect(grafo.aristas).toHaveLength(2);
    expect(grafo.ramas.get("cat:1")).toEqual(["tema:1"]);
  });

  it("descarta aristas con extremos ausentes y respeta el orden de los índices", () => {
    const grafo = crearGrafo();
    anadirNodo(grafo, nodo("a"));
    anadirNodo(grafo, nodo("b"));
    anadirNodo(grafo, nodo("c"));
    const aristas: Arista[] = [
      arista("c", "a"),
      arista("a", "fantasma"),
      arista("a", "b", "contiene"),
    ];
    expect(aristasConIndices({ ...grafo, aristas })).toEqual([
      { de: 2, a: 0, intensidad: 0.8 },
      { de: 0, a: 1, intensidad: 0.8 },
    ]);
  });

  it("no inventa nodos ni ramas cuando la fuente llega vacía", () => {
    const grafo = grafoDeFuente([], [arista("x", "y", "contiene")]);
    expect(grafo.nodos.size).toBe(0);
    expect(grafo.aristas).toHaveLength(0);
    expect(grafo.ramas.size).toBe(0);
    expect(aristasConIndices(grafo)).toEqual([]);
  });
});
