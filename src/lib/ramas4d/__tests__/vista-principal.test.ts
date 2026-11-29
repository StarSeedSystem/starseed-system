import { describe, it, expect } from "vitest";
import type { Arista, Nodo } from "../modelo";
import {
  aristasIndices,
  enlaceMultiverso,
  grafoDeFuente,
  rotuloVista,
} from "../vista-principal";

function nodo(id: string, extra: Partial<Nodo> = {}): Nodo {
  return {
    id,
    tipo: "tema",
    titulo: id,
    formato: "texto",
    ref: `/conocimiento/${id}`,
    alcance: "publico",
    dueno: "ana",
    capas: ["conocimiento"],
    t_creado: 1000,
    t_actividad: 1000,
    peso: 1,
    etiquetas: [],
    ...extra,
  };
}

const nodos = new Map<string, Nodo>([
  ["cat:1", nodo("cat:1", { tipo: "carpeta" })],
  ["cat:2", nodo("cat:2", { tipo: "carpeta" })],
  ["tema:1", nodo("tema:1")],
]);

const aristas: Arista[] = [
  { de: "cat:1", a: "cat:2", tipo: "contiene", t: 1000, intensidad: 1 },
  { de: "tema:1", a: "cat:2", tipo: "cita", t: 1000, intensidad: 0.8 },
  { de: "cat:1", a: "fantasma", tipo: "contiene", t: 1000, intensidad: 1 },
];

describe("grafoDeFuente", () => {
  it("crea nodos, aristas y ramas de contención sin aristas colgantes", () => {
    const grafo = grafoDeFuente({ nodos, aristas });
    expect(grafo.nodos.size).toBe(3);
    expect(grafo.aristas).toHaveLength(2);
    expect(grafo.ramas.get("cat:1")).toEqual(["cat:2"]);
    expect(grafo.aristas.some((a) => a.a === "fantasma")).toBe(false);
  });
});

describe("aristasIndices", () => {
  it("traduce identificadores a índices de inserción y descarta las colgantes", () => {
    const grafo = grafoDeFuente({ nodos, aristas });
    expect(aristasIndices(grafo)).toEqual([
      { de: 0, a: 1, intensidad: 1 },
      { de: 2, a: 1, intensidad: 0.8 },
    ]);
  });
});

describe("selector de vista", () => {
  it("rotula el motor como vista principal y la anterior como clásica", () => {
    expect(rotuloVista("motor")).toBe("Ramas 4D");
    expect(rotuloVista("clasica")).toBe("Vista clásica");
  });

  it("enlaza con el Multiverso 5D", () => {
    expect(enlaceMultiverso()).toBe("/multiverso");
  });
});
