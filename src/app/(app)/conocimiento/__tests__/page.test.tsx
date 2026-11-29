import { describe, expect, it } from "vitest";
import { anadirNodo, crearGrafo, type Arista, type Nodo } from "@/lib/ramas4d/modelo";
import {
  aristasParaDisposicion,
  grafoDeConocimiento,
  textoDeVista,
  type VistaConocimiento,
} from "../page";

function nodo(id: string, tipo: string, alcance: Nodo["alcance"], dueno = "yo"): Nodo {
  return {
    id,
    tipo,
    titulo: id,
    formato: "texto",
    ref: `/conocimiento/${id}`,
    alcance,
    dueno,
    capas: ["conocimiento"],
    t_creado: 1000,
    t_actividad: 2000,
    peso: 1,
    etiquetas: [],
  };
}

function arista(de: string, a: string, tipo: string): Arista {
  return { de, a, tipo, t: 1000, intensidad: 0.8 };
}

describe("red de conocimiento · grafo del motor Ramas 4D", () => {
  it("convierte las aristas «contiene» en ramas del árbol", () => {
    const nodos = new Map([
      ["cat:1", nodo("cat:1", "carpeta", "publico")],
      ["cat:2", nodo("cat:2", "carpeta", "publico")],
      ["tema:1", nodo("tema:1", "tema", "publico")],
    ]);
    const aristas = [arista("cat:1", "cat:2", "contiene"), arista("tema:1", "cat:2", "cita")];
    const grafo = grafoDeConocimiento(nodos, aristas, { id: "yo" });
    expect(grafo.nodos.size).toBe(3);
    expect(grafo.aristas).toHaveLength(2);
    expect(grafo.ramas.get("cat:1")).toEqual(["cat:2"]);
  });

  it("lo privado ajeno no aparece en la red", () => {
    const nodos = new Map([
      ["cat:publica", nodo("cat:publica", "carpeta", "publico", "otra")],
      ["cat:privada", nodo("cat:privada", "carpeta", "privado", "otra")],
    ]);
    const grafo = grafoDeConocimiento(nodos, [], { id: "yo" });
    expect([...grafo.nodos.keys()]).toEqual(["cat:publica"]);
  });

  it("ignora aristas cuyos extremos no existen en el grafo", () => {
    const nodos = new Map([["cat:1", nodo("cat:1", "carpeta", "publico")]]);
    const grafo = grafoDeConocimiento(nodos, [arista("cat:1", "tema:fantasma", "cita")], { id: "yo" });
    expect(grafo.aristas).toHaveLength(0);
    expect(grafo.ramas.size).toBe(0);
  });

  it("traduce las aristas a índices para la física de disposición", () => {
    const grafo = crearGrafo();
    anadirNodo(grafo, nodo("cat:1", "carpeta", "publico"));
    anadirNodo(grafo, nodo("tema:1", "tema", "publico"));
    grafo.aristas.push(arista("cat:1", "tema:1", "cita"));
    expect(aristasParaDisposicion(grafo)).toEqual([{ de: 0, a: 1, intensidad: 0.8 }]);
  });

  it("la cabecera distingue el motor nuevo de la vista clásica", () => {
    const vistas: VistaConocimiento[] = ["motor", "clasica"];
    expect(textoDeVista("motor").descripcion).toMatch(/Ramas 4D/i);
    expect(textoDeVista("clasica").descripcion).toMatch(/clásica/i);
    expect(new Set(vistas.map((vista) => textoDeVista(vista).titulo)).size).toBe(1);
  });
});
