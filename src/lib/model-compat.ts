/**
 * Validación de compatibilidad de modelos de IA.
 *
 * Recibe un catálogo de modelos con sus requerimientos de RAM y un modelo
 * objetivo, y devuelve si el modelo cabe en la capacidad disponible.
 *
 * 100 % pura: sin acceso a red, sin efectos laterales, sin filesystem.
 */

export interface ModeloMetadato {
  id: string;
  nombre: string;
  ramMinGB: number;
  ramMaxGB: number;
}

export interface ValidacionResultado {
  cabe: boolean;
  mensaje: string;
  ramNecesaria: number;
}

export function validarCompatibilidad(
  catalogo: ModeloMetadato[],
  modeloId: string,
  ramDisponibleGB: number
): ValidacionResultado {
  if (!catalogo || catalogo.length === 0) {
    return {
      cabe: false,
      mensaje: "Catálogo de modelos vacío o no proporcionado",
      ramNecesaria: 0,
    };
  }

  if (!modeloId) {
    return {
      cabe: false,
      mensaje: "ID de modelo no proporcionado",
      ramNecesaria: 0,
    };
  }

  if (ramDisponibleGB === null || ramDisponibleGB === undefined || ramDisponibleGB < 0) {
    return {
      cabe: false,
      mensaje: "RAM disponible inválida",
      ramNecesaria: 0,
    };
  }

  const modelo = catalogo.find((m) => m.id === modeloId);

  if (!modelo) {
    return {
      cabe: false,
      mensaje: `Modelo "${modeloId}" no encontrado en el catálogo`,
      ramNecesaria: 0,
    };
  }

  const minReq = modelo.ramMinGB;

  if (ramDisponibleGB >= minReq) {
    return {
      cabe: true,
      mensaje: `El modelo "${modelo.nombre}" cabe con ${ramDisponibleGB}GB de RAM (mínimo requerido: ${minReq}GB)`,
      ramNecesaria: minReq,
    };
  }

  const faltante = minReq - ramDisponibleGB;

  return {
    cabe: false,
    mensaje: `El modelo "${modelo.nombre}" requiere ${minReq}GB mínimo, pero solo dispones de ${ramDisponibleGB}GB (faltan ${faltante}GB)`,
    ramNecesaria: minReq,
  };
}
