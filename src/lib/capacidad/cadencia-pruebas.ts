export interface Franja {
  neurone: string
  inicioMs: number
  finMs: number
}

export interface Planificacion {
  lanzarEnMs: number
  esperaMs: number
  conflicto: string | null
}

export function haySolape(a: Franja, b: Franja): boolean {
  const sinSolape = a.finMs <= b.inicioMs || b.finMs <= a.inicioMs
  return !sinSolape
}

export function planificarSiguiente(
  inicioDeseadoMs: number,
  franjasOcupadas: readonly Franja[],
  separacionMs = 65000
): Planificacion {
  if (separacionMs < 0) {
    throw new RangeError("La separación no puede ser negativa")
  }

  for (const franja of franjasOcupadas) {
    if (franja.finMs < franja.inicioMs) {
      throw new RangeError("El finMs no puede ser menor que el inicioMs")
    }
  }

  const sorted = [...franjasOcupadas].sort((a, b) => a.inicioMs - b.inicioMs)
  let lanzarEnMs = inicioDeseadoMs
  let conflicto: string | null = null
  let iteraciones = 0
  const maxIteraciones = sorted.length + 1

  while (iteraciones < maxIteraciones) {
    iteraciones++
    let nuevoLanzarEnMs = lanzarEnMs
    let nuevoConflicto: string | null = conflicto

    for (const franja of sorted) {
      const candidata: Franja = { neurone: "candidata", inicioMs: nuevoLanzarEnMs, finMs: nuevoLanzarEnMs + 1 }

      if (haySolape(candidata, franja)) {
        if (franja.finMs + separacionMs > nuevoLanzarEnMs) {
          nuevoLanzarEnMs = franja.finMs + separacionMs
          nuevoConflicto = franja.neurone
        }
      } else if (nuevoLanzarEnMs > franja.finMs) {
        const distancia = nuevoLanzarEnMs - franja.finMs
        if (distancia < separacionMs) {
          if (franja.finMs + separacionMs > nuevoLanzarEnMs) {
            nuevoLanzarEnMs = franja.finMs + separacionMs
            nuevoConflicto = franja.neurone
          }
        }
      }
    }

    if (nuevoLanzarEnMs === lanzarEnMs && nuevoConflicto === conflicto) {
      break
    }
    lanzarEnMs = nuevoLanzarEnMs
    conflicto = nuevoConflicto
  }

  const esperaMs = Math.max(0, lanzarEnMs - inicioDeseadoMs)
  return { lanzarEnMs, esperaMs, conflicto }
}