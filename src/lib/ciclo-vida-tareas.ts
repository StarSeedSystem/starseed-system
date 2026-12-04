export type EstadoTarea = "creada" | "en_progreso" | "completada" | "fallida" | "cancelada";

export interface Tarea {
    id: string;
    estado: EstadoTarea;
    cola_id: string;
    creado_en: string;
    actualizado_en: string;
    duracion_ms: number;
}

export interface InformeCicloVida {
    tareas_totales: number;
    tareas_por_estado: Record<EstadoTarea, number>;
    tareas_activas: number;
    tareas_completadas: number;
    tareas_fallidas: number;
    tareas_canceladas: number;
    duracion_promedio_ms: number;
    salud_ciclo_vida: "excelente" | "estable" | "critica" | "desconocida";
}

export function validarCicloVida(tareas: Tarea[]): InformeCicloVida {
    const total = tareas.length;
    const por_estado: Record<EstadoTarea, number> = {
        creada: 0,
        en_progreso: 0,
        completada: 0,
        fallida: 0,
        cancelada: 0,
    };

    let duracion_total = 0;
    let tareas_con_duracion = 0;

    for (const tarea of tareas) {
        por_estado[tarea.estado]++;
        if (tarea.estado === "completada" || tarea.estado === "fallida") {
            duracion_total += tarea.duracion_ms;
            tareas_con_duracion++;
        }
    }

    const duracion_promedio = tareas_con_duracion > 0 ? duracion_total / tareas_con_duracion : 0;
    
    let salud: InformeCicloVida["salud_ciclo_vida"] = "desconocida";
    if (total > 0) {
        const tasa_fallos = (por_estado.fallida / total);
        if (tasa_fallos > 0.5) salud = "critica";
        else if (tasa_fallos > 0.2) salud = "estable";
        else salud = "excelente";
    }

    return {
        tareas_totales: total,
        tareas_por_estado: por_estado,
        tareas_activas: por_estado.creada + por_estado.en_progreso,
        tareas_completadas: por_estado.completada,
        tareas_fallidas: por_estado.fallida,
        tareas_canceladas: por_estado.cancelada,
        duracion_promedio_ms: duracion_promedio,
        salud_ciclo_vida: salud,
    };
}
