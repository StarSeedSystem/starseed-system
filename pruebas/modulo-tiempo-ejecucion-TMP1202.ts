export interface TiempoEjecucion {
  inicio: number
  fin?: number
  duracionMs?: number
  memoriaMaximaMB: number
  memoriaPromedioMB: number
}

export type EstadoSaludMemoria = "saludable" | "advertencia" | "critico"
export type PrioridadTarea = "baja" | "media" | "alta"

export interface ResultadoVerificacionMemoria {
  estado: EstadoSaludMemoria
  prioridad: PrioridadTarea
}

export interface ReporteTiempoEjecucion {
  duracionMs: number
  memoriaMaximaMB: number
  memoriaPromedioMB: number
  recomendaciones: string[]
}

export function iniciarCronometro(memoriaInicialMB: number = 0): TiempoEjecucion {
  return {
    inicio: Date.now(),
    memoriaMaximaMB: memoriaInicialMB,
    memoriaPromedioMB: memoriaInicialMB,
  }
}

export function detenerCronometro(cronometro: TiempoEjecucion, memoriaFinalMB: number = 0): TiempoEjecucion {
  const fin = Date.now()
  const duracionMs = Math.max(0, fin - cronometro.inicio)
  const memoriaMaximaMB = Math.max(cronometro.memoriaMaximaMB, memoriaFinalMB)
  const memoriaPromedioMB = Math.round((cronometro.memoriaPromedioMB + memoriaFinalMB) / 2)
  return {
    ...cronometro,
    fin,
    duracionMs,
    memoriaMaximaMB,
    memoriaPromedioMB,
  }
}

export function verificarLimetasMemoria(memoriaActualMB: number, umbralMB: number): ResultadoVerificacionMemoria {
  if (memoriaActualMB >= umbralMB * 1.5) {
    return { estado: "critico", prioridad: "alta" }
  }
  if (memoriaActualMB >= umbralMB) {
    return { estado: "advertencia", prioridad: "media" }
  }
  return { estado: "saludable", prioridad: "baja" }
}

export function generarReporteTiempo(cronometro: TiempoEjecucion): ReporteTiempoEjecucion {
  const duracionMs = cronometro.duracionMs ?? 0
  const recomendaciones: string[] = []
  if (cronometro.memoriaMaximaMB > 500) {
    recomendaciones.push("Reducir uso de memoria máxima en tareas paralelas.")
  } else {
    recomendaciones.push("Uso de memoria dentro de parámetros normales.")
  }
  if (duracionMs > 60000) {
    recomendaciones.push("La tarea superó un minuto de ejecución; optimizar bucles.")
  } else {
    recomendaciones.push("Duración de ejecución óptima.")
  }
  return {
    duracionMs,
    memoriaMaximaMB: cronometro.memoriaMaximaMB,
    memoriaPromedioMB: cronometro.memoriaPromedioMB,
    recomendaciones,
  }
}
