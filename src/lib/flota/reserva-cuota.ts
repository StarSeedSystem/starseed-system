export interface EstadoCuota {
  modelo: string
  limite: number
  usado: number
}

export const RESERVA_FRACCION = 0.2

export function disponibleParaGastar(estado: EstadoCuota, reserva = RESERVA_FRACCION): number {
  if (estado.limite <= 0) {
    throw new RangeError("El límite debe ser mayor que 0")
  }
  if (estado.usado < 0) {
    throw new RangeError("El uso no puede ser negativo")
  }
  if (reserva < 0 || reserva > 1) {
    throw new RangeError("La reserva debe estar entre 0 y 1")
  }

  const reservaAbsoluta = estado.limite * reserva
  const disponible = estado.limite - estado.usado - reservaAbsoluta
  return Math.max(0, disponible)
}

export function puedeLanzar(
  estado: EstadoCuota,
  costeEstimado: number,
  reserva = RESERVA_FRACCION
): { permitido: boolean; motivo: string } {
  const disponible = disponibleParaGastar(estado, reserva)
  if (costeEstimado <= disponible) {
    return { permitido: true, motivo: "" }
  }
  return {
    permitido: false,
    motivo: `El coste (${costeEstimado}) supera la holgura disponible (${disponible}) y se comería la reserva del ${(reserva * 100).toFixed(0)}%`,
  }
}

export function ordenarPorHolgura(estados: EstadoCuota[]): EstadoCuota[] {
  return [...estados].sort((a, b) => {
    const holguraA = (a.limite - a.usado) / a.limite
    const holguraB = (b.limite - b.usado) / b.limite
    if (holguraB !== holguraA) {
      return holguraB - holguraA
    }
    return a.modelo.localeCompare(b.modelo)
  })
}