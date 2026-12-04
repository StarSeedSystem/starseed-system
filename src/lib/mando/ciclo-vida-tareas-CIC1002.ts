export interface TareaCicloVida {
    id: string;
    estado: "creada" | "en_progreso" | "completada" | "fallida" | "cancelada";
    cola_id: string;
    creado_en: string;
    actualizado_en: string;
    duracion_ms: number;
}

export interface ResultadoCicloVida {
    tareas_totales: number;
    tareas_por_estado: {
        creada: number;
        en_progreso: number;
        completada: number;
        fallida: number;
        cancelada: number;
    };
    tareas_activas: number;
    tareas_completadas: number;
    tareas_fallidas: number;
    tareas_canceladas: number;
    duracion_promedio_ms: number;
    salud_ciclo_vida: "saludable" | "con_fallas" | "con_canceladas";
}

export function validarCicloVidaTareas(
    tareas: TareaCicloVida[]
): ResultadoCicloVida {
    const total = tareas.length;
    const porEstado = {
        creada: 0,
        en_progreso: 0,
        completada: 0,
        fallida: 0,
        cancelada: 0,
    };

    let activas = 0;
    let completadas = 0;
    let fallidas = 0;
    let canceladas = 0;
    let sumaDuracion = 0;
    let contadorDuracion = 0;

    for (const tarea of tareas) {
        porEstado[tarea.estado]++;

        if (tarea.estado === "creada" || tarea.estado === "en_progreso") {
            activas++;
        }

        if (tarea.estado === "completada") {
            completadas++;
            sumaDuracion += tarea.duracion_ms;
            contadorDuracion++;
        }

        if (tarea.estado === "fallida") {
            fallidas++;
            sumaDuracion += tarea.duracion_ms;
            contadorDuracion++;
        }

        if (tarea.estado === "cancelada") {
            canceladas++;
        }
    }

    const promedio = contadorDuracion > 0 ? Math.round(sumaDuracion / contadorDuracion) : 0;

    let salud: "saludable" | "con_fallas" | "con_canceladas" = "saludable";

    if (fallidas > 0) {
        salud = "con_fallas";
    } else if (canceladas > 0) {
        salud = "con_canceladas";
    }

    return {
        tareas_totales: total,
        tareas_por_estado: porEstado,
        tareas_activas: activas,
        tareas_completadas: completadas,
        tareas_fallidas: fallidas,
        tareas_canceladas: canceladas,
        duracion_promedio_ms: promedio,
        salud_ciclo_vida: salud,
    };
}