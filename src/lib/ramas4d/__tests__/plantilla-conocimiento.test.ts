import { describe, it, expect } from "vitest";
import type { Arista, Nodo } from "../modelo";
import { crearGrafo } from "../modelo";
import { construirGrafoConocimiento, padresConocimiento } from "../plantillas/conocimiento";

function nodo(id: string, tipo: Nodo["tipo"], titulo: string): Nodo {
  return {
    id,
    tipo,
    titulo,
    formato: "documento",
    ref: `/conocimiento/${id}`,
    alcance: "publico",
    dueno: "autora",
    capas: ["conocimiento"],
    t_creado: 1000,
    t_actividad: 1000,
    peso: 1,
    etiquetas: [],
  };
}

function fuente() {
  const nodos = new Map<string, Nodo>([
    ["cat:raiz", nodo("cat:raiz", "carpeta", "Ciencia")],
    ["cat:hija", nodo("cat:hija", "carpeta", "Física")],
    ["tema:1", nodo("tema:1", "tema", "Gravedad")],
  ]);
  const aristas: Arista[] = [
    { de: "cat:raiz", a: "cat:hija", tipo: "contiene", t: 1000, intensidad: 1 },
    { de: "tema:1", a: "cat:hija", tipo: "cita", t: 1000, intensidad: 0.8 },
  ];
  return { nodos, aristas };
}

describe("construirGrafoConocimiento", () => {
  it("conserva nodos y aristas de la fuente sin inventar registros", () => {
    const grafo = construirGrafoConocimiento(fuente(), 2000);
    expect(grafo.nodos.size).toBe(3);
    expect(grafo.aristas).toHaveLength(2);
    expect(grafo.nodos.get("tema:1")?.titulo).toBe("Gravedad");
  });

  it("deriva las ramas solo de las aristas «contiene»", () => {
    const grafo = construirGrafoConocimiento(fuente(), 2000);
    expect(grafo.ramas.get("cat:raiz")).toEqual(["cat:hija"]);
    expect(grafo.ramas.has("cat:hija")).toBe(false);
  });

  it("descarta aristas cuyos extremos no existen", () => {
    const entrada = fuente();
    entrada.aristas.push({ de: "tema:1", a: "fantasma", tipo: "cita", t: 1, intensidad: 1 });
    const grafo = construirGrafoConocimiento(entrada, 2000);
    expect(grafo.aristas).toHaveLength(2);
  });

  it("empieza vacío sin fuente", () => {
    const grafo = construirGrafoConocimiento({ nodos: new Map(), aristas: [] }, 2000);
    expect(grafo.nodos.size).toBe(0);
    expect(grafo.aristas).toHaveLength(0);
    expect(grafo.ramas.size).toBe(0);
  });
});

describe("padresConocimiento", () => {
  it("devuelve el índice del padre y -1 en las raíces", () => {
    const grafo = construirGrafoConocimiento(fuente(), 2000);
    const ids = [...grafo.nodos.keys()];
    const padres = padresConocimiento(grafo, ids);
    expect(padres[ids.indexOf("cat:raiz")]).toBe(-1);
    expect(padres[ids.indexOf("cat:hija")]).toBe(ids.indexOf("cat:raiz"));
    expect(padres[ids.indexOf("tema:1")]).toBe(-1);
  });

  it("no depende del orden de las claves: cada padre cae donde toca", () => {
    const grafo = crearGrafo();
    const ids = ["a", "b", "c"];
    grafo.ramas.set("b", ["c"]);
    expect(padresConocimiento(grafo, ids)).toEqual([-1, -1, 1]);
  });
});
