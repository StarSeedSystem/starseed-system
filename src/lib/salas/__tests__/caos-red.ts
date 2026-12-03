import { SincroniaSala } from "../sincronia-sala";

export interface ConfigCaos {
  latenciaMs?: number;
  perdidaPct?: number;
  duplicadosPct?: number;
  reordenPct?: number;
  particion?: boolean;
}

let caosActivo: ConfigCaos | null = null;
const originalEnviar = new Map<SincroniaSala, (clienteId: string, datos: unknown) => void>();

export function caosRed(config: ConfigCaos): () => void {
  if (caosActivo) {
    throw new Error("Ya hay un caos de red activo. Llama a la función de limpieza primero.");
  }

  caosActivo = { ...config };

  return () => {
    caosActivo = null;
    originalEnviar.clear();
  };
}

export function aplicarCaosRed<T>(
  sala: SincroniaSala,
  clienteId: string,
  datos: T,
  enviarReal: (clienteId: string, datos: T) => void
): void {
  if (!caosActivo) {
    enviarReal(clienteId, datos);
    return;
  }

  const { latenciaMs = 0, perdidaPct = 0, duplicadosPct = 0, reordenPct = 0 } = caosActivo;

  if (Math.random() * 100 < perdidaPct) {
    return;
  }

  const enviarConRetraso = () => {
    enviarReal(clienteId, datos);
  };

  if (latenciaMs > 0) {
    setTimeout(enviarConRetraso, latenciaMs);
  } else {
    enviarConRetraso();
  }

  if (Math.random() * 100 < duplicadosPct) {
    const retrasoDuplicado = latenciaMs + Math.random() * 50;
    setTimeout(() => enviarReal(clienteId, datos), retrasoDuplicado);
  }
}

export function obtenerConfigCaos(): ConfigCaos | null {
  return caosActivo ? { ...caosActivo } : null;
}

export function hayCaosActivo(): boolean {
  return caosActivo !== null;
}