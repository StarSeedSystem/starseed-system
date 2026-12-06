/**
 * salud-neuronas · monitoreo de salud del enjambre de neuronas (capacidad-1002 · CX1002).
 * Módulo puro: sin red, sin disco, sin credenciales ni procesos.
 */

export type CategoriaSalud = "optima" | "saludable" | "advertencia" | "critica";

export interface EstadoNeurona {
  id: string;
  salud_global: number;
  cpu_pct: number;
  memoria_pct: number;
  tareas_en_cola: number;
  latencia_ms: number;
}

export interface NeuronaConCategoria extends EstadoNeurona {
  categoria: CategoriaSalud;
}

export interface EstadisticasGenerales {
  total: number;
  por_categoria: Record<CategoriaSalud, number>;
  porcentaje_criticas: number;
  porcentaje_sanas: number;
}

export function clasificarNeurona(salud_global: number): CategoriaSalud {
  if (salud_global > 80) return "optima";
  if (salud_global > 60) return "saludable";
  if (salud_global > 40) return "advertencia";
  return "critica";
}

export function obtenerNeuronasPorCategoria(
  neuronas: EstadoNeurona[],
): Record<CategoriaSalud, NeuronaConCategoria[]> {
  const resultado: Record<CategoriaSalud, NeuronaConCategoria[]> = {
    optima: [],
    saludable: [],
    advertencia: [],
    critica: [],
  };

  for (const neurona of neuronas) {
    const categoria = clasificarNeurona(neurona.salud_global);
    resultado[categoria].push({ ...neurona, categoria });
  }

  return resultado;
}

export function obtenerNeuronasCriticas(neuronas: EstadoNeurona[]): NeuronaConCategoria[] {
  return neuronas
    .filter((n) => clasificarNeurona(n.salud_global) === "critica")
    .map((n) => ({ ...n, categoria: "critica" as CategoriaSalud }));
}

export function obtenerEstadisticasGenerales(neuronas: EstadoNeurona[]): EstadisticasGenerales {
  const porCategoria = obtenerNeuronasPorCategoria(neuronas);
  const total = neuronas.length;
  const criticas = porCategoria.critica.length;
  const sanas = porCategoria.optima.length + porCategoria.saludable.length;

  return {
    total,
    por_categoria: {
      optima: porCategoria.optima.length,
      saludable: porCategoria.saludable.length,
      advertencia: porCategoria.advertencia.length,
      critica: criticas,
    },
    porcentaje_criticas: total > 0 ? Math.round((criticas / total) * 100) : 0,
    porcentaje_sanas: total > 0 ? Math.round((sanas / total) * 100) : 0,
  };
}
