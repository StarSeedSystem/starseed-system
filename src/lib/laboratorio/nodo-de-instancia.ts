// Laboratorio de Astraura — resolución pura de nodo por instancia 3D.

export interface NodoConId {
  id: string;
}

/**
 * Resuelve un nodo a partir de un array de nodos y un identificador de instancia 3D.
 * Devuelve null si no hay instancia válida, es negativo o está fuera de rango.
 */
export function resolverNodoPorInstancia<T extends NodoConId>(
  nodos: T[],
  instanceId: number | undefined | null
): T | null {
  if (instanceId === undefined || instanceId === null) return null;
  if (typeof instanceId !== "number" || Number.isNaN(instanceId)) return null;
  if (instanceId < 0 || instanceId >= nodos.length) return null;
  return nodos[instanceId] ?? null;
}
