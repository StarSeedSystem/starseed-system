export interface EstadoMemoria {
  ramTotalGB: number;
  ramLibreGB: number;
  intercambioUsadoGB: number;
  intercambioTotalGB: number;
}

export interface PeticionCarga {
  modeloGB: number;
  margenGB?: number;
}

export type Veredicto = {
  accion: 'cargar' | 'rechazar' | 'descargar-otro';
  motivo: string;
  sobranteGB: number;
};

export function decidirCarga(
  estado: EstadoMemoria,
  peticion: PeticionCarga,
  cargadosGB?: number[] | undefined
) {
  const { ramTotalGB, ramLibreGB, intercambioUsadoGB, intercambioTotalGB } =
    estado;
  const { modeloGB, margenGB = 1 } = peticion;

  if (ramTotalGB < 0 || ramLibreGB < 0 || intercambioUsadoGB < 0 || intercambioTotalGB < 0 || modeloGB < 0 || margenGB < 0) {
    throw new Error('Los valores de memoria y modelo no pueden ser negativos');
  }

  if (!Number.isFinite(ramTotalGB) || !Number.isFinite(ramLibreGB) || !Number.isFinite(intercambioUsadoGB) || !Number.isFinite(intercambioTotalGB) || !Number.isFinite(modeloGB) || !Number.isFinite(margenGB)) {
    throw new Error('Los valores de memoria y modelo no pueden ser NaN o Infinity');
  }

  if (intercambioTotalGB > 0 && intercambioUsadoGB / intercambioTotalGB > 0.8) {
    const sobrante = Number((ramLibreGB - margenGB).toFixed(2));
    return {
      accion: 'rechazar',
      motivo: 'El intercambio está ocupado por encima del 80 %. No se puede cargar el modelo.',
      sobranteGB: sobrante,
    };
  }

  const ramDisponible = ramLibreGB - margenGB;

  if (ramDisponible >= modeloGB) {
    const sobrante = Number((ramDisponible - modeloGB).toFixed(2));
    return {
      accion: 'cargar',
      motivo: 'El modelo cabe en la RAM libre con el margen aplicado.',
      sobranteGB: sobrante,
    };
  }

  if (cargadosGB && cargadosGB.length > 0) {
    const modeloMax = Math.max(...cargadosGB);
    const ramConDescarga = ramLibreGB + modeloMax;
    const ramDisponibleConDescarga = ramConDescarga - margenGB;

    if (ramDisponibleConDescarga >= modeloGB) {
      const sobrante = Number((ramDisponibleConDescarga - modeloGB).toFixed(2));
      return {
        accion: 'descargar-otro',
        motivo: 'El modelo no cabe, pero al descargar el modelo más grande cargado cabría.',
        sobranteGB: sobrante,
      };
    }
  }

  const sobrante = Number((ramLibreGB - margenGB).toFixed(2));
  return {
    accion: 'rechazar',
    motivo: 'El modelo no cabe en la RAM libre disponible.',
    sobranteGB: sobrante,
  };
}