export interface CapaProduccionPuntero {
  id: string;
  nombre: string;
  nodo: string;
  rutaRelativa: string;
  driveId: string;
  canalMetaGenesis: string;
}

export type CapasCuentaState = {
  capas: CapaProduccionPuntero[];
};

export const CAPA_PRODUCCION_ID = "produccion-starseed";

export async function obtenerCapasCuenta(userId: string): Promise<CapasCuentaState> {
  return { capas: [] };
}

export function registrarCapa(
  state: CapasCuentaState,
  capa: CapaProduccionPuntero
): CapasCuentaState {
  return {
    ...state,
    capas: [...state.capas.filter((c) => c.id !== capa.id), capa],
  };
}

export function obtenerCapaPorId(
  state: CapasCuentaState,
  id: string
): CapaProduccionPuntero | undefined {
  return state.capas.find((c) => c.id === id);
}

export function eliminarCapa(
  state: CapasCuentaState,
  id: string
): CapasCuentaState {
  return {
    ...state,
    capas: state.capas.filter((c) => c.id !== id),
  };
}

export function tieneCapa(state: CapasCuentaState, id: string): boolean {
  return state.capas.some((c) => c.id === id);
}

export function filtrarCapasPorNodo(
  state: CapasCuentaState,
  nodo: string
): CapasCuentaState {
  return {
    ...state,
    capas: state.capas.filter((c) => c.nodo === nodo),
  };
}

export function estaSinRed(capa: CapaProduccionPuntero): boolean {
  return !capa.driveId || !capa.driveId.startsWith("1");
}

export function crearCapaProduccion(
  data: {
    nombre: string;
    nodo: string;
    rutaRelativa: string;
    driveId: string;
    canalMetaGenesis: string;
  }
): CapaProduccionPuntero {
  return {
    id: CAPA_PRODUCCION_ID,
    ...data,
  };
}
