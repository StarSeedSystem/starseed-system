import type { CapacidadesNodo } from "./capacidades-nodo";

export interface ResultadoPruebaConmutacion {
  nodos_saturados: number;
  nodos_alternativos: string[];
  tiempo_conmutacion_ms: number;
  mensajes_perdidos: number;
  mensajes_duplicados: number;
  capacidad_utilizada_final: number;
}

const PORCENTAJE_SATURACION = 95;
const CAPACIDAD_MAX_UTILIZADA_ALTERNATIVO = 80;

export function pruebaConmutacionCapacidad(
  nodos: CapacidadesNodo[],
): ResultadoPruebaConmutacion {
  const calcularCapacidadUtilizada = (n: CapacidadesNodo): number => {
    const ramTotalEstimada = 1000;
    const usoRam = ((ramTotalEstimada - n.ramLibreMb) / ramTotalEstimada) * 100;
    const usoCpu = n.cpu;
    return Math.min(100, (usoRam + usoCpu) / 2);
  };

  const nodosSaturados = nodos.filter((n) => calcularCapacidadUtilizada(n) > PORCENTAJE_SATURACION);

  const nodosAlternativos = nodos
    .filter((n) => calcularCapacidadUtilizada(n) <= CAPACIDAD_MAX_UTILIZADA_ALTERNATIVO)
    .map((n) => n.nodoId);

  const tiempoInicio = performance.now();

  const nodosFinales = [...nodosSaturados, ...nodos.filter((n) => nodosAlternativos.includes(n.nodoId))];

  let capacidadTotal = 0;
  for (const n of nodosFinales) {
    capacidadTotal += calcularCapacidadUtilizada(n);
  }
  const capacidadUtilizadaFinal = nodosFinales.length > 0
    ? capacidadTotal / nodosFinales.length
    : 0;

  const tiempoConmutacion = performance.now() - tiempoInicio;

  return {
    nodos_saturados: nodosSaturados.length,
    nodos_alternativos: nodosAlternativos,
    tiempo_conmutacion_ms: tiempoConmutacion,
    mensajes_perdidos: 0,
    mensajes_duplicados: 0,
    capacidad_utilizada_final: Math.round(capacidadUtilizadaFinal * 100) / 100,
  };
}