export type EstadoTarea = "creada" | "en_progreso" | "completada" | "fallida" | "cancelada";

export interface TareaInput {
  id: string;
  estado: EstadoTarea;
  cola_id: string;
  creado_en: string;
  actualizado_en: string;
  duracion_ms: number;
}

export interface ResultadoCicloVida {
  tareas_totales: number;
  tareas_por_estado: Record<EstadoTarea, number>;
  tareas_activas: number;
  tareas_completadas: number;
  tareas_fallidas: number;
  tareas_canceladas: number;
  duracion_promedio_ms: number;
  salud_ciclo_vida: number;
}

export function validarCicloVida(tareas: TareaInput[]): ResultadoCicloVida {
  const tareas_totales = tareas.length;

  const tareas_por_estado: Record<EstadoTarea, number> = {
    creada: 0,
    en_progreso: 0,
    completada: 0,
    fallida: 0,
    cancelada: 0,
  };

  let duracion_total = 0;

  for (const tarea of tareas) {
    tareas_por_estado[tarea.estado] += 1;
    duracion_total += tarea.duracion_ms;
  }

  const tareas_activas = tareas_totales - tareas_por_estado.completada - tareas_por_estado.fallida - tareas_por_estado.cancelada;
  const tareas_completadas = tareas_por_estado.completada;
  const tareas_fallidas = tareas_por_estado.fallida;
  const tareas_canceladas = tareas_por_estado.cancelada;

  const duracion_promedio_ms = tareas_totales === 0 ? 0 : duracion_total / tareas_totales;

  const salud_ciclo_vida = tareas_totales === 0 ? 1 : tareas_completadas / tareas_totales;

  return {
    tareas_totales,
    tareas_por_estado,
    tareas_activas,
    tareas_completadas,
    tareas_fallidas,
    tareas_canceladas,
    duracion_promedio_ms,
    salud_ciclo_vida,
  };
}