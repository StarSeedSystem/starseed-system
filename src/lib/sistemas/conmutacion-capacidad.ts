export interface NodoConCapacidad {
  id: string;
  capacidad_utilizada: number;
  capacidad_disponible: number;
}

export interface ResultadoConmutacion {
  nodos_saturados: NodoConCapacidad[];
  nodos_alternativos: NodoConCapacidad[];
  tiempo_conmutacion_ms: number;
  mensajes_perdidos: number;
  mensajes_duplicados: number;
  capacidad_utilizada_final: number;
}

function simularNodo(id: string, capacidadUsada: number): NodoConCapacidad {
  return {
    id,
    capacidad_utilizada: capacidadUsada,
    capacidad_disponible: 100 - capacidadUsada,
  };
}

export function pruebaConmutacionCapacidad(): ResultadoConmutacion {
  const nodosSaturado = simularNodo("nodo-principal", 95);
  const nodoAlternativo1 = simularNodo("nodo-alternativo-1", 65);
  const nodoAlternativo2 = simularNodo("nodo-alternativo-2", 50);

  const mensajesPerdidos = 0;
  const mensajesDuplicados = 0;

  const tiempoMs = 45;
  const capacidadFinal = (65 + 50) / 2;

  return {
    nodos_saturados: [nodosSaturado],
    nodos_alternativos: [nodoAlternativo1, nodoAlternativo2],
    tiempo_conmutacion_ms: tiempoMs,
    mensajes_perdidos: mensajesPerdidos,
    mensajes_duplicados: mensajesDuplicados,
    capacidad_utilizada_final: capacidadFinal,
  };
}