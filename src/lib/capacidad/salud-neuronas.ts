/**
 * salud-neuronas · monitoreo de salud del enjambre de neuronas (CX1002 · capacidad-1002).
 * Módulo puro: sin red, sin disco, sin credenciales ni procesos.
 */

export type CategoriaSalud = "óptima" | "saludable" | "advertencia" | "crítica";

/** Estado de una neurona para monitoreo de salud. */
export interface EstadoNeuronaSalud {
  id: string;
  salud_global: number;
  cpu_pct: number;
  memoria_pct: number;
  tareas_en_cola: number;
  latencia_ms: number;
}

/** Conteo de neuronas por categoría. */
export interface ConteoPorCategoria {
  óptima: number;
  saludable: number;
  advertencia: number;
  crítica: number;
}

/** Estadísticas generales del enjambre. */
export interface EstadisticasGenerales {
  total: number;
  porcentaje_criticas: number;
  porcentaje_sanas: number;
  porcentaje_advertencia: number;
  conteo_por_categoria: ConteoPorCategoria;
}

/** Clasifica una neurona según su salud_global. */
export function clasificarNeurona(neurona: EstadoNeuronaSalud): CategoriaSalud {
  const salud = neurona.salud_global;
  if (salud > 80) return "óptima";
  if (salud > 60) return "saludable";
  if (salud > 40) return "advertencia";
  return "crítica";
}

/** Calcula estadísticas generales del enjambre. */
export function obtenerEstadisticasGenerales(
  neuronas: EstadoNeuronaSalud[],
): EstadisticasGenerales {
  const conteo: ConteoPorCategoria = {
    óptima: 0,
    saludable: 0,
    advertencia: 0,
    crítica: 0,
  };

  for (const neurona of neuronas) {
    const categoria = clasificarNeurona(neurona);
    conteo[categoria]++;
  }

  const total = neuronas.length;
  if (total === 0) {
    return {
      total: 0,
      porcentaje_criticas: 0,
      porcentaje_sanas: 0,
      porcentaje_advertencia: 0,
      conteo_por_categoria: conteo,
    };
  }

  const porcentaje_criticas = Math.round((conteo.crítica / total) * 100);
  const porcentaje_sanas = Math.round(((conteo.óptima + conteo.saludable) / total) * 100);
  const porcentaje_advertencia = Math.round((conteo.advertencia / total) * 100);

  return {
    total,
    porcentaje_criticas,
    porcentaje_sanas,
    porcentaje_advertencia,
    conteo_por_categoria: conteo,
  };
}

/** Obtiene neuronas filtradas por categoría. */
export function obtenerNeuronasPorCategoria(
  neuronas: EstadoNeuronaSalud[],
  categoria: CategoriaSalud,
): EstadoNeuronaSalud[] {
  return neuronas.filter((n) => clasificarNeurona(n) === categoria);
}

/** Obtiene solo las neuronas en estado crítico. */
export function obtenerNeuronasCriticas(
  neuronas: EstadoNeuronaSalud[],
): EstadoNeuronaSalud[] {
  return obtenerNeuronasPorCategoria(neuronas, "crítica");
}