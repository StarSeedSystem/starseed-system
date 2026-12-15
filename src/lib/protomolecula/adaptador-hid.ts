/**
 * Protomolécula · ADAPTADOR HID (WebHID).
 * Recibe un puerto inyectado con alRecibirInforme, emite solo cambios > 0.01 y devuelve desconexión.
 * Mismo contrato que adaptador-gamepad: no toca navigator.hid directamente.
 */
import type { FuenteControl } from "./vinculos-control";

export interface MapaHid {
  [idDispositivo: string]: Array<{ byte: number; invertir?: boolean; min?: number; max?: number }>;
}

export const mapaHidPorDefecto: MapaHid = {};

/** Conversión pura: byte bruto → 0..1 según configuración. */
export function valorDeByte(byte: number, cfg: { byte: number; invertir?: boolean; min?: number; max?: number }): number {
  const min = cfg.min ?? 0;
  const max = cfg.max ?? 255;
  if (max === min) return 0;
  let v = (byte - min) / (max - min);
  v = Math.max(0, Math.min(1, v));
  return cfg.invertir ? 1 - v : v;
}

interface InformeHid {
  idDispositivo: string;
  idInforme: number;
  datos: Uint8Array;
}

interface PuertoHid {
  alRecibirInforme(cb: (informe: InformeHid) => void): () => void;
}

export function conectarHid(
  puerto: PuertoHid,
  alCambiar: (fuente: FuenteControl, valor: number) => void,
  mapa?: MapaHid,
): () => void {
  const mapaEfectivo = mapa ?? mapaHidPorDefecto;
  const previos = new Map<string, number>();

  const cleanup = puerto.alRecibirInforme((informe) => {
    const configDispositivo = mapaEfectivo[informe.idDispositivo];
    if (!configDispositivo) return;
    if (informe.datos.length === 0) return;

    for (const cfg of configDispositivo) {
      if (cfg.byte < 0 || cfg.byte >= informe.datos.length) continue;
      const byteBruto = informe.datos[cfg.byte];
      const valor = valorDeByte(byteBruto, cfg);
      const clave = `${informe.idDispositivo}:${cfg.byte}`;
      const anterior = previos.get(clave) ?? -1;
      if (Math.abs(valor - anterior) > 0.01) {
        previos.set(clave, valor);
        const fuente: FuenteControl = { tipo: "hid", dispositivo: informe.idDispositivo, byte: cfg.byte };
        alCambiar(fuente, valor);
      }
    }
  });

  return () => {
    cleanup();
    previos.clear();
  };
}
