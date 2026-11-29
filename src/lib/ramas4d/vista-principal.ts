import type { Arista, Grafo4D, Nodo } from './modelo';
import { anadirArista, anadirNodo, crearGrafo } from './modelo';

export type VistaPagina = 'motor' | 'clasica';

/** Lectura cruda de una fuente Ramas 4D (referencias, nunca contenido privado). */
export interface LecturaFuente {
  nodos: Map<string, Nodo>;
  aristas: Arista[];
}

export const RUTA_MULTIVERSO = '/multiverso';

export function rotuloVista(vista: VistaPagina): string {
  return vista === 'motor' ? 'Ramas 4D' : 'Vista clásica';
}

export function enlaceMultiverso(): string {
  return RUTA_MULTIVERSO;
}

/**
 * Convierte la lectura de una fuente en el grafo del motor, con las ramas de
 * contención que el visor usa para agrupar. Descarta aristas colgantes.
 */
export function grafoDeFuente(lectura: LecturaFuente): Grafo4D {
  const grafo = crearGrafo();
  for (const nodo of lectura.nodos.values()) anadirNodo(grafo, nodo);
  for (const arista of lectura.aristas) anadirArista(grafo, arista);
  for (const arista of lectura.aristas) {
    if (arista.tipo !== 'contiene') continue;
    if (!grafo.nodos.has(arista.de) || !grafo.nodos.has(arista.a)) continue;
    const hijos = grafo.ramas.get(arista.de) ?? [];
    if (!hijos.includes(arista.a)) hijos.push(arista.a);
    grafo.ramas.set(arista.de, hijos);
  }
  return grafo;
}

export interface AristaIndice {
  de: number;
  a: number;
  intensidad: number;
}

/** Aristas con los índices de inserción que espera la disposición por fuerza. */
export function aristasIndices(grafo: Grafo4D): AristaIndice[] {
  const indice = new Map([...grafo.nodos.keys()].map((id, i) => [id, i]));
  const salida: AristaIndice[] = [];
  for (const arista of grafo.aristas) {
    const de = indice.get(arista.de);
    const a = indice.get(arista.a);
    if (de !== undefined && a !== undefined) salida.push({ de, a, intensidad: arista.intensidad });
  }
  return salida;
}
