export interface ModeloMetadato {
  id: string
  nombre: string
  ramMinGB: number
  ramMaxGB: number
}

export function validarCompatibilidad(
  catalogo: ModeloMetadato[],
  modeloId: string,
  ramDisponibleGB: number
): { cabe: boolean; mensaje: string; ramNecesaria: number } {
  if (ramDisponibleGB < 0) {
    return {
      cabe: false,
      mensaje: "La RAM disponible no puede ser negativa",
      ramNecesaria: 0,
    }
  }

  if (!catalogo || !Array.isArray(catalogo)) {
    return {
      cabe: false,
      mensaje: "Catálogo inválido",
      ramNecesaria: 0,
    }
  }

  const modelo = catalogo.find((m) => m.id === modeloId)

  if (!modelo) {
    return {
      cabe: false,
      mensaje: `Modelo '${modeloId}' no encontrado en el catálogo`,
      ramNecesaria: 0,
    }
  }

  const ramNecesaria = modelo.ramMinGB
  const cabe = ramDisponibleGB >= ramNecesaria

  return {
    cabe,
    mensaje: cabe
      ? `El modelo '${modelo.nombre}' es compatible con la RAM disponible`
      : `RAM insuficiente para el modelo '${modelo.nombre}'. Requiere mínimo ${ramNecesaria} GB`,
    ramNecesaria,
  }
}
