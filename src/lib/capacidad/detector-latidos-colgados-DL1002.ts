export type Latido = {
  timestampMs: number
  bytes: number
  load: number
  estado: "escribiendo" | "revisando" | "terminado"
}

export type VeredictoLatido =
  | { veredicto: "colgado-por-silencio"; evidencia: string; msSinLatido: number; bytesUltimaVentana: number; loadMedio: number }
  | { veredicto: "api-colgada"; evidencia: string; msSinLatido: number; bytesUltimaVentana: number; loadMedio: number }
  | { veredicto: "lento-por-carga"; evidencia: string; msSinLatido: number; bytesUltimaVentana: number; loadMedio: number }
  | { veredicto: "escribiendo"; evidencia: string; msSinLatido: number; bytesUltimaVentana: number; loadMedio: number }
  | { veredicto: "terminado"; evidencia: string; msSinLatido: number; bytesUltimaVentana: number; loadMedio: number }
  | { veredicto: "sin-datos"; evidencia: string; msSinLatido: number; bytesUltimaVentana: number; loadMedio: number }

export function evaluarLatidos(
  agenteId: string,
  latidos: Latido[],
  opciones?: {
    umbralSilencioMs?: number
    ventanaBytesMs?: number
    loadBajo?: number
    ahoraMs?: number
  }
): VeredictoLatido {
  const ahora = opciones?.ahoraMs ?? Date.now()
  const umbralSilencio = opciones?.umbralSilencioMs ?? 180000
  const ventanaBytes = opciones?.ventanaBytesMs ?? 300000
  const bajo = opciones?.loadBajo ?? 0.2

  if (latidos.length === 0) {
    return {
      veredicto: "sin-datos",
      evidencia: "Sin latidos recibidos",
      msSinLatido: 0,
      bytesUltimaVentana: 0,
      loadMedio: 0,
    }
  }

  const ultimo = latidos[latidos.length - 1]

  if (ultimo.timestampMs > ahora) {
    return {
      veredicto: "sin-datos",
      evidencia: "Latidos con timestamp en el futuro",
      msSinLatido: 0,
      bytesUltimaVentana: 0,
      loadMedio: 0,
    }
  }

  if (ultimo.estado === "terminado") {
    return {
      veredicto: "terminado",
      evidencia: "Proceso terminado correctamente",
      msSinLatido: ahora - ultimo.timestampMs,
      bytesUltimaVentana: ultimo.bytes,
      loadMedio: ultimo.load,
    }
  }

  if (ahora - ultimo.timestampMs > umbralSilencio) {
    const bytesUltimaVentana = latidos
      .filter((l) => ahora - l.timestampMs <= ventanaBytes)
      .reduce((sum, l) => sum + l.bytes, 0)
    const loadMedio = latidos.reduce((sum, l) => sum + l.load, 0) / latidos.length

    return {
      veredicto: "colgado-por-silencio",
      evidencia: `Sin latido desde hace ${ahora - ultimo.timestampMs} ms, bytes en ventana: ${bytesUltimaVentana}, load medio: ${loadMedio.toFixed(2)}`,
      msSinLatido: ahora - ultimo.timestampMs,
      bytesUltimaVentana,
      loadMedio,
    }
  }

  const bytesEnUltimaVentana = latidos
    .filter((l) => ahora - l.timestampMs <= ventanaBytes)
    .map((l) => l.bytes)

  const ultimosBytes = bytesEnUltimaVentana[bytesEnUltimaVentana.length - 1]
  const bytesCrecen = bytesEnUltimaVentana.length > 1 && ultimosBytes > bytesEnUltimaVentana[0]

  const loadMedio = latidos.reduce((sum, l) => sum + l.load, 0) / latidos.length

  if (!bytesCrecen && loadMedio < bajo) {
    return {
      veredicto: "api-colgada",
      evidencia: `Bytes estancados: ${bytesEnUltimaVentana.join(",")} en ventana ${ventanaBytes} ms, load medio ${loadMedio.toFixed(2)}`,
      msSinLatido: ahora - ultimo.timestampMs,
      bytesUltimaVentana: ultimosBytes,
      loadMedio,
    }
  }

  if (!bytesCrecen && loadMedio >= bajo) {
    return {
      veredicto: "lento-por-carga",
      evidencia: `Bytes estancados en ventana ${ventanaBytes} ms, load medio ${loadMedio.toFixed(2)}`,
      msSinLatido: ahora - ultimo.timestampMs,
      bytesUltimaVentana: ultimosBytes,
      loadMedio,
    }
  }

  return {
    veredicto: "escribiendo",
    evidencia: `Bytes creciendo, load medio ${loadMedio.toFixed(2)}`,
    msSinLatido: ahora - ultimo.timestampMs,
    bytesUltimaVentana: ultimosBytes,
    loadMedio,
  }
}

export function resumirLatidos(
  agentes: { agenteId: string; latidos: Latido[] }[],
  opciones?: { ahoraMs?: number }
): { total: number; colgados: string[]; lentos: string[]; escribiendo: string[]; terminados: string[] } {
  const ahora = opciones?.ahoraMs ?? Date.now()
  const colgados: string[] = []
  const lentos: string[] = []
  const escribiendo: string[] = []
  const terminados: string[] = []

  for (const { agenteId, latidos } of agentes) {
    const r = evaluarLatidos(agenteId, latidos, { ahora })
    switch (r.veredicto) {
      case "colgado-por-silencio":
        colgados.push(agenteId)
        break
      case "lento-por-carga":
        lentos.push(agenteId)
        break
      case "escribiendo":
        escribiendo.push(agenteId)
        break
      case "terminado":
        terminados.push(agenteId)
        break
    }
  }

  return {
    total: agentes.length,
    colgados,
    lentos,
    escribiendo,
    terminados,
  }
}