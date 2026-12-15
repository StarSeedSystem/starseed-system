/**
 * Protomolécula · ADAPTADOR HID (F6). Lee informes de entrada de dispositivos HID (superficies de
 * control, pedales), los normaliza con un mapa por dispositivo y emite solo cambios significativos.
 * El puerto se INYECTA: aquí nunca se toca navigator.hid; quien llama conecta con WebHID y pasa el
 * puerto. Mismo contrato que adaptador MIDI/gamepad: conectar devuelve la función de desconexión.
 */
import type { FuenteControl } from "./vinculos-control";

export interface InformeHid { idDispositivo: string; idInforme: number; datos: Uint8Array }

/** Lo mínimo del puerto WebHID que se usa: la suscripción a informes de entrada y su baja. */
export interface PuertoHid {
  alRecibirInforme(cb: (informe: InformeHid) => void): () => void;
}

export interface EntradaMapaHid { byte: number; invertir?: boolean; min?: number; max?: number }
/** Configuración por dispositivo (idDispositivo → qué bytes leer y cómo). */
export type MapaHid = Record<string, EntradaMapaHid[]>;

/** Sin mapa no hay nada que leer: quien llame define el suyo. */
export const mapaHidPorDefecto: MapaHid = {};

const UMBRAL_CAMBIO = 0.01;

/** Pura: byte crudo → 0..1 con min/max (0 y 255 por omisión) recortado e invertir opcional. */
export function valorDeByte(b: number, cfg: Omit<EntradaMapaHid, "byte">): number {
  const min = cfg.min ?? 0;
  const max = cfg.max ?? 255;
  if (!Number.isFinite(b) || !(max > min)) return 0;
  const x = Math.min(1, Math.max(0, (b - min) / (max - min)));
  return cfg.invertir ? 1 - x : x;
}

export function conectarHid(
  puerto: PuertoHid,
  alCambiar: (fuente: FuenteControl, valor: number) => void,
  mapa: MapaHid = mapaHidPorDefecto,
): () => void {
  const previos = new Map<string, number>();
  const baja = puerto.alRecibirInforme((informe) => {
    if (!informe || !informe.datos) return;
    const entradas = mapa[informe.idDispositivo];
    if (!entradas) return;
    for (const cfg of entradas) procesarEntrada(informe, cfg, previos, alCambiar);
  });
  return () => {
    baja();
    previos.clear();
  };
}

function procesarEntrada(
  informe: InformeHid,
  cfg: EntradaMapaHid,
  previos: Map<string, number>,
  alCambiar: (fuente: FuenteControl, valor: number) => void,
): void {
  const { datos } = informe;
  if (!Number.isInteger(cfg.byte) || (cfg.byte ?? 0) < 0 || cfg.byte >= datos.length) return;
  const valor = valorDeByte(datos[cfg.byte], cfg);
  const clave = `${informe.idDispositivo}:${cfg.byte}`;
  const previo = previos.get(clave);
  if (previo !== undefined && Math.abs(valor - previo) <= UMBRAL_CAMBIO) return;
  previos.set(clave, valor);
  alCambiar({ tipo: "hid", dispositivo: informe.idDispositivo, byte: cfg.byte }, valor);
}
