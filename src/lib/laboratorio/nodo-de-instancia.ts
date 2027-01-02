export function obtenerNodoPorInstanceId<T>(
  instanceId: number | undefined,
  nodos: T[]
): T | null {
  if (instanceId === undefined || instanceId === null || instanceId < 0) return null;
  if (instanceId >= nodos.length) return null;
  return nodos[instanceId];
}