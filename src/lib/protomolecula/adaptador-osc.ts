/**
 * Protomolécula · ADAPTADOR OSC (F6). Parsea paquetes OSC (mensajes y bundles) y convierte
 * el primer argumento numérico/booleano a 0..1. Emite solo cambios. Puerto inyectado.
 * Módulo PURO: sin red, sin reloj, sin `node:*`.
 */
import type { FuenteControl } from "./vinculos-control";

export interface MensajeOsc {
  direccion: string;
  args: Array<number | string | boolean>;
}

export interface PuertoOsc {
  escuchar(cb: (bytes: Uint8Array) => void): () => void;
}

export interface OpcionesOsc {
  prefijo?: string;
}

const MAX_MENSAJES = 64;
const MAX_BYTES = 4096;
const PREFIJO_DEFECTO = "/starseed/";

function leerCadena(bytes: Uint8Array, offset: number): { valor: string; siguiente: number } | null {
  let fin = offset;
  while (fin < bytes.length && bytes[fin] !== 0) fin++;
  if (fin >= bytes.length) return null;
  const valor = new TextDecoder().decode(bytes.slice(offset, fin));
  const longitudConNulo = fin - offset + 1;
  const pad = (4 - (longitudConNulo % 4)) % 4;
  const siguiente = fin + 1 + pad;
  return { valor, siguiente };
}

function leerInt32(bytes: Uint8Array, offset: number): number | null {
  if (offset + 4 > bytes.length) return null;
  const dv = new DataView(bytes.buffer, bytes.byteOffset + offset, 4);
  return dv.getInt32(0, false);
}

function leerFloat32(bytes: Uint8Array, offset: number): number | null {
  if (offset + 4 > bytes.length) return null;
  const dv = new DataView(bytes.buffer, bytes.byteOffset + offset, 4);
  return dv.getFloat32(0, false);
}

function parsearMensaje(bytes: Uint8Array, offset: number): { mensaje: MensajeOsc; siguiente: number } | null {
  const dir = leerCadena(bytes, offset);
  if (!dir || !dir.valor.startsWith("/")) return null;
  const etiquetas = leerCadena(bytes, dir.siguiente);
  if (!etiquetas || !etiquetas.valor.startsWith(",")) return null;
  const args: Array<number | string | boolean> = [];
  let pos = etiquetas.siguiente;
  for (let i = 1; i < etiquetas.valor.length; i++) {
    const tag = etiquetas.valor[i];
    if (tag === "i") {
      const v = leerInt32(bytes, pos);
      if (v === null) return null;
      args.push(v);
      pos += 4;
    } else if (tag === "f") {
      const v = leerFloat32(bytes, pos);
      if (v === null) return null;
      args.push(v);
      pos += 4;
    } else if (tag === "s") {
      const str = leerCadena(bytes, pos);
      if (!str) return null;
      args.push(str.valor);
      pos = str.siguiente;
    } else if (tag === "T") {
      args.push(true);
    } else if (tag === "F") {
      args.push(false);
    } else {
      return null;
    }
  }
  return { mensaje: { direccion: dir.valor, args }, siguiente: pos };
}

function parsearBundle(bytes: Uint8Array, offset: number): { mensajes: MensajeOsc[]; siguiente: number } | null {
  const id = leerCadena(bytes, offset);
  if (!id || id.valor !== "#bundle") return null;
  if (id.siguiente + 8 > bytes.length) return null;
  let pos = id.siguiente + 8;
  const mensajes: MensajeOsc[] = [];
  while (pos < bytes.length && mensajes.length < MAX_MENSAJES) {
    if (pos + 4 > bytes.length) break;
    const dv = new DataView(bytes.buffer, bytes.byteOffset + pos, 4);
    const size = dv.getUint32(0, false);
    pos += 4;
    if (pos + size > bytes.length) break;
    const elemento = bytes.slice(pos, pos + size);
    const parseado = parsearPaqueteOsc(elemento);
    mensajes.push(...parseado);
    pos += size;
  }
  return { mensajes, siguiente: pos };
}

export function parsearPaqueteOsc(bytes: Uint8Array): MensajeOsc[] {
  if (bytes.length > MAX_BYTES || bytes.length === 0) return [];
  const primeros = new TextDecoder().decode(bytes.slice(0, Math.min(8, bytes.length)));
  if (primeros.startsWith("#bundle")) {
    const res = parsearBundle(bytes, 0);
    return res?.mensajes ?? [];
  }
  const res = parsearMensaje(bytes, 0);
  return res ? [res.mensaje] : [];
}

function convertirA01(args: Array<number | string | boolean>): number | null {
  for (const a of args) {
    if (typeof a === "number") {
      if (Number.isInteger(a)) return a >= 0 && a <= 1 ? a : (a > 1 ? 1 : 0);
      return a >= 0 && a <= 1 ? a : (a > 1 ? 1 : 0);
    }
    if (typeof a === "boolean") return a ? 1 : 0;
  }
  return null;
}

export function conectarOsc(
  puerto: PuertoOsc,
  alCambiar: (fuente: FuenteControl, valor: number) => void,
  opciones: OpcionesOsc = {}
): () => void {
  const prefijo = opciones.prefijo ?? PREFIJO_DEFECTO;
  const vistos = new Map<string, number>();
  let activo = true;

  const baja = puerto.escuchar((bytes: Uint8Array) => {
    if (!activo) return;
    const mensajes = parsearPaqueteOsc(bytes);
    for (const m of mensajes) {
      if (!m.direccion.startsWith(prefijo)) continue;
      const valor = convertirA01(m.args);
      if (valor === null) continue;
      const anterior = vistos.get(m.direccion);
      if (anterior !== valor) {
        vistos.set(m.direccion, valor);
        alCambiar({ tipo: "osc", direccion: m.direccion }, valor);
      }
    }
  });

  return () => {
    if (!activo) return;
    activo = false;
    baja();
    vistos.clear();
  };
}
