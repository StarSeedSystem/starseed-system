import { visiblePara, type Observador } from "../alcance";
import type { Arista, Nodo } from "../modelo";
import type { Fuente } from "./tipos";
import type { FilaVariacion } from "@/lib/variaciones/datos";

export function construirNodosVariaciones(
  filas: FilaVariacion[],
  observador: Observador,
  ahora: number,
): { nodos: Map<string, Nodo>; aristas: Arista[] } {
  const nodos = new Map<string, Nodo>();
  const aristas: Arista[] = [];
  return { nodos, aristas };
}

): Fuente {
  return {
    id: "variaciones",
    capa: "variaciones",
    leer: async () => ({ nodos: new Map(), aristas: [] }),
    suscribir: (cb) => () => {},
  };
}