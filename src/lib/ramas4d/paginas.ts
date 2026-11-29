/**
 * Apoyo puro para las páginas que pasan al motor de Ramas 4D (MV1125X).
 * La vista del motor es la principal; la anterior queda como «Vista clásica».
 */

import type { Arista, Grafo4D, Nodo } from './modelo';
import { anadirArista, anadirNodo, crearGrafo } from './modelo';

export type VistaMotor = 'motor' | 'clasica';

export interface OpcionVista {
  id: VistaMotor;
  rotulo: string;
  descripcion: string;
}

export const VISTAS_MOTOR: readonly OpcionVista[] = [
  {
    id: 'motor',
    rotulo: 'Ramas 4D',
    descripcion: 'La vista viva del motor: ramas, capas y tiempo.',
  },
  {
    id: 'clasica',
    rotulo: 'Vista clásica',
    descripcion: 'La vista anterior, tal como estaba.',
  },
];

/** La vista del motor es la principal por defecto. */
export function vistaInicial(): VistaMotor {
  return 'motor';
}

export interface AristaIndice {
  de: number;
  a: number;
  intensidad: number;
}

/** Convierte la lectura de una fuente en un grafo 4D con sus ramas. */
export function grafoDeFuente(
  nodos: Iterable<Nodo>,
  aristas: readonly Arista[],
): Grafo4D {
  const grafo = crearGrafo();
  for (const nodo of nodos) {
    anadirNodo(grafo, nodo);
  }
  for (const arista of aristas) {
    anadirArista(grafo, arista);
  }
  return conRamas(grafo);
}

/** Aristas con índices en el orden de inserción de los nodos (para la física). */
export function aristasConIndices(grafo: Grafo4D): AristaIndice[] {
  const indice = new Map<string, number>();
  let i = 0;
  for (const id of grafo.nodos.keys()) {
    indice.set(id, i);
    i += 1;
  }
  const salida: AristaIndice[] = [];
  for (const arista of grafo.aristas) {
    const de = indice.get(arista.de);
    const a = indice.get(arista.a);
    if (de === undefined || a === undefined) continue;
    salida.push({ de, a, intensidad: arista.intensidad });
  }
  return salida;
}

/** Deriva las ramas padre → hijos de las aristas «contiene». */
function conRamas(grafo: Grafo4D): Grafo4D {
  for (const arista of grafo.aristas) {
    if (arista.tipo !== 'contiene') continue;
    const hijos = grafo.ramas.get(arista.de) ?? [];
    if (!hijos.includes(arista.a)) {
      hijos.push(arista.a);
      grafo.ramas.set(arista.de, hijos);
    }
  }
  return grafo;
}
