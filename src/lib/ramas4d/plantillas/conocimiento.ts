import type { Arista, Grafo4D, Nodo } from "../modelo";
import { anadirArista, anadirNodo, crearGrafo } from "../modelo";

/**
 * Plantilla Conocimiento de Ramas 4D (MV1125X).
 * Solo reordena lo que ya devuelve la fuente: categorías como sistemas y temas
 * como cuerpos, sin crear registros ni copiar contenido privado al grafo.
 */
export interface FuenteConocimiento {
  nodos: Map<string, Nodo>;
  aristas: Arista[];
}

export function construirGrafoConocimiento(fuente: FuenteConocimiento, ahora: number): Grafo4D {
  const grafo = crearGrafo();
  for (const nodo of fuente.nodos.values()) anadirNodo(grafo, nodo);
  for (const arista of fuente.aristas) {
    const añadida = anadirArista(grafo, { ...arista, t: arista.t || ahora });
    if (!añadida || arista.tipo !== "contiene") continue;
    const hijos = grafo.ramas.get(arista.de) ?? [];
    if (!hijos.includes(arista.a)) hijos.push(arista.a);
    grafo.ramas.set(arista.de, hijos);
  }
  return grafo;
}

export function padresConocimiento(grafo: Grafo4D, ids: readonly string[]): number[] {
  const indice = new Map(ids.map((id, i) => [id, i]));
  const padreDe = new Map<string, string>();
  for (const [padre, hijos] of grafo.ramas) {
    for (const hijo of hijos) {
      if (!padreDe.has(hijo)) padreDe.set(hijo, padre);
    }
  }
  return ids.map((id) => {
    const padre = padreDe.get(id);
    const indicePadre = padre !== undefined ? indice.get(padre) : undefined;
    return indicePadre ?? -1;
  });
}
