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
  accion: "cargar" | "rechazar" | "descargar-otro";
  motivo: string;
  sobranteGB: number;
};

function validarNoNegativoNaN(valor: number, nombre: string): void {
  if (valor < 0 || Number.isNaN(valor)) {
    throw new Error("Valor inválido: los números no pueden ser negativos ni NaN.");
  }
}

function validarEstado(estado: EstadoMemoria): void {
  validarNoNegativoNaN(estado.ramTotalGB, "ramTotalGB");
  validarNoNegativoNaN(estado.ramLibreGB, "ramLibreGB");
  validarNoNegativoNaN(estado.intercambioUsadoGB, "intercambioUsadoGB");
  validarNoNegativoNaN(estado.intercambioTotalGB, "intercambioTotalGB");
}

function validarPeticion(peticion: PeticionCarga): void {
  validarNoNegativoNaN(peticion.modeloGB, "modeloGB");
  if (peticion.margenGB !== undefined) {
    validarNoNegativoNaN(peticion.margenGB, "margenGB");
  }
}

function obtenerModeloMayor(modelos: string[]): number {
  if (modelos.length === 0) return 0;
  const extractSize = (id: string): number => {
    const match = id.match(/(\d+(?:\.\d+)?)b$/);
    return match ? parseFloat(match[1]) : 0;
  };
  const sizes = modelos.map(extractSize);
  return Math.max(...sizes);
}

export function decidirCarga(
  estado: EstadoMemoria,
  peticion: PeticionCarga,
  cargadosGB?: string[]
): Veredicto {
  validarEstado(estado);
  validarPeticion(peticion);

  const margen = peticion.margenGB ?? 1;

  const intercambioOcupado = estado.intercambioTotalGB > 0
    ? estado.intercambioUsadoGB / estado.intercambioTotalGB
    : 0;

  if (intercambioOcupado > 0.8) {
    const sobrante = parseFloat(
      (estado.ramLibreGB - estado.intercambioTotalGB - peticion.modeloGB).toFixed(2)
    );
    return {
      accion: "rechazar",
      motivo: `Intercambio ocupado al ${(intercambioOcupado * 100).toFixed(2)}%, no se puede cargar.`,
      sobranteGB: sobrante,
    };
  }

  const espacioDisponible = estado.ramLibreGB - margen;

  if (espacioDisponible >= peticion.modeloGB) {
    const sobrante = parseFloat((espacioDisponible - peticion.modeloGB).toFixed(2));
    return {
      accion: "cargar",
      motivo: "RAM disponible suficiente para el modelo.",
      sobranteGB: sobrante,
    };
  }

  const modeloMayor = obtenerModeloMayor(cargadosGB ?? []);

  const espacioConDescarga = espacioDisponible + modeloMayor;

  if (espacioConDescarga >= peticion.modeloGB) {
    const modeloAMayor = cargadosGB ?? []
      .reduce((prev, curr) => {
        const extractSize = (id: string): number => {
          const match = id.match(/(\d+(?:\.\d+)?)b$/);
          return match ? parseFloat(match[1]) : 0;
        };
        const currSize = extractSize(curr);
        const prevSize = extractSize(prev);
        return currSize > prevSize ? curr : prev;
      }, "" as string);

    const sobrante = parseFloat((espacioConDescarga - peticion.modeloGB).toFixed(2));
    return {
      accion: "descargar-otro",
      motivo: `Se debe descargar ${modeloAMayor} para cargar el nuevo modelo.`,
      sobranteGB: sobrante,
    };
  }

  const sobrante = parseFloat((espacioDisponible + modeloMayor - peticion.modeloGB).toFixed(2));
  return {
    accion: "rechazar",
    motivo: "RAM insuficiente y no hay modelo que descargar para caber.",
    sobranteGB: sobrante,
  };
}