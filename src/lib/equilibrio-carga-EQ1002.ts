export interface ColaConPeso {
  id: string;
  peso: number;
}

export interface ParametrosEquilibrio {
  colas: ColaConPeso[];
  tareasTotales: number;
  colaBloqueada?: string;
}

export interface RepartoCola {
  id: string;
  teorico: number;
  real: number;
  desviacion_pct: number;
}

export interface ResultadoEquilibrio {
  tareas_totales: number;
  reparto_teorico: Record<string, number>;
  reparto_real: Record<string, number>;
  desviacion_maxima_pct: number;
  cola_bloqueada: string | null;
  tareas_redirigidas: number;
  equilibrio_ok: boolean;
}

export function equilibraCarga(params: ParametrosEquilibrio): ResultadoEquilibrio {
  const { colas, tareasTotales, colaBloqueada } = params;

  const colasActivas = colaBloqueada
    ? colas.filter((c) => c.id !== colaBloqueada)
    : colas;

  const pesoTotal = colasActivas.reduce((acc, c) => acc + c.peso, 0);

  const repartoTeorico: Record<string, number> = {};
  const repartoReal: Record<string, number> = {};

  for (const cola of colas) {
    const peso = cola.peso;
    const teorico = Math.round((peso / pesoTotal) * tareasTotales);
    repartoTeorico[cola.id] = teorico;
  }

  let tareasAsignadas = 0;
  for (const cola of colasActivas) {
    const asignadas = repartoTeorico[cola.id];
    repartoReal[cola.id] = asignadas;
    tareasAsignadas += asignadas;
  }

  const diferencia = tareasTotales - tareasAsignadas;
  if (diferencia !== 0 && colasActivas.length > 0) {
    repartoReal[colasActivas[0].id] += diferencia;
  }

  if (colaBloqueada) {
    repartoReal[colaBloqueada] = 0;
  }

  let desviacionMaxima = 0;
  for (const cola of colasActivas) {
    const teorico = repartoTeorico[cola.id];
    const real = repartoReal[cola.id];
    const desviacion = teorico > 0 ? Math.abs((real - teorico) / teorico) * 100 : 0;
    if (desviacion > desviacionMaxima) {
      desviacionMaxima = desviacion;
    }
  }

  const tareasRedirigidas = colaBloqueada ? repartoTeorico[colaBloqueada] : 0;
  const equilibrioOk = desviacionMaxima <= 5;

  return {
    tareas_totales: tareasTotales,
    reparto_teorico: repartoTeorico,
    reparto_real: repartoReal,
    desviacion_maxima_pct: Number(desviacionMaxima.toFixed(2)),
    cola_bloqueada: colaBloqueada ?? null,
    tareas_redirigidas: tareasRedirigidas,
    equilibrio_ok: equilibrioOk,
  };
}