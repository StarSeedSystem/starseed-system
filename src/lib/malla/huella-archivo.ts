/**
 * huella-archivo — la huella SHA-256 de un archivo entero y el acuse con métricas que devuelve el aparato que lo
 * recibe (LAB1220B · 2026-12-21).
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 * `calcularSha256` es la función COMÚN: la usan el que envía (huella de origen de una prueba, adjunto por el servidor),
 * el que recibe (huella del archivo recompuesto, en `archivo.ok`) y la verificación de lo bajado del servidor.
 * `leerAcuseDestino` lee los campos opcionales de `archivo.ok`: lo que falta o tiene mala forma queda en `null`
 * («sin medir»); nunca se rellena con lo de origen. Puro: sin DOM ni `node:*` (lo importa código de cliente).
 */

/** Lo que se escribe cuando el destino no midió la huella. Nunca es una huella válida. */
export const HUELLA_SIN_MEDIR = "sin-medir";

/** Por encima de esto el receptor no calcula la huella entera (WebCrypto la pide de una vez en memoria): «sin medir». */
export const MAX_BYTES_HUELLA = 256 * 1024 * 1024;

const RE_HUELLA = /^[0-9a-f]{64}$/;
const RE_VIA = /^[a-z0-9][a-z0-9-]{0,47}$/;

export function esHuella(x: unknown): x is string {
  return typeof x === "string" && RE_HUELLA.test(x);
}

/** SHA-256 en hex de unos bytes (Blob, ArrayBuffer o vista). `null` si no hay WebCrypto o falla la lectura. Nunca lanza. */
export async function calcularSha256(datos: Blob | ArrayBuffer | ArrayBufferView): Promise<string | null> {
  try {
    const subtle = globalThis.crypto?.subtle;
    if (!subtle) return null;
    let bytes: Uint8Array;
    if (typeof Blob !== "undefined" && datos instanceof Blob) bytes = new Uint8Array(await datos.arrayBuffer());
    else if (datos instanceof ArrayBuffer) bytes = new Uint8Array(datos);
    else if (ArrayBuffer.isView(datos)) bytes = new Uint8Array(datos.buffer, datos.byteOffset, datos.byteLength);
    else return null;
    const h = new Uint8Array(await subtle.digest("SHA-256", bytes as Uint8Array<ArrayBuffer>));
    let s = "";
    for (let i = 0; i < h.length; i++) s += h[i].toString(16).padStart(2, "0");
    return s;
  } catch {
    return null;
  }
}

/** Lo que el aparato que recibe dice del archivo. `null` = no lo midió (o un aparato anterior que no lo manda). */
export interface AcuseArchivoDestino {
  /** SHA-256 del archivo recompuesto, medido en el destino. */
  huella: string | null;
  /** Bytes del archivo recompuesto. */
  bytes: number | null;
  /** Milisegundos, medidos en el destino, del primer trozo guardado al último. */
  msTrozos: number | null;
  /** Por dónde llegaron los trozos según el destino (la ruta que mide, o la vía de su recepción), en forma corta. */
  via: string | null;
  /** true si algún trozo llegó por el relevo de otra neurona de la cuenta; false si ninguno; null si no se sabe. */
  relevo: boolean | null;
}

export const ACUSE_SIN_MEDIR: AcuseArchivoDestino = Object.freeze({ huella: null, bytes: null, msTrozos: null, via: null, relevo: null });

function entero(x: unknown): number | null {
  return typeof x === "number" && Number.isInteger(x) && x >= 0 && x <= Number.MAX_SAFE_INTEGER ? x : null;
}

/** Lee (sin confiar) los campos de métricas de un `archivo.ok`. Nunca lanza. */
export function leerAcuseDestino(x: unknown): AcuseArchivoDestino {
  if (!x || typeof x !== "object") return { ...ACUSE_SIN_MEDIR };
  const o = x as Record<string, unknown>;
  const h = typeof o.huella === "string" ? o.huella.toLowerCase() : null;
  return {
    huella: esHuella(h) ? h : null,
    bytes: entero(o.bytes),
    msTrozos: entero(o.msTrozos),
    via: typeof o.via === "string" && RE_VIA.test(o.via) ? o.via : null,
    relevo: typeof o.relevo === "boolean" ? o.relevo : null,
  };
}

/** Una vía legible («Relé por otra neurona de tu cuenta») en forma corta para el acuse y el registro. */
export function viaCorta(texto: string | null | undefined): string | null {
  if (typeof texto !== "string") return null;
  const s = texto
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48)
    .replace(/-+$/g, "");
  return RE_VIA.test(s) ? s : null;
}

/** Vía de la recepción que corresponde al relevo de otra neurona de la cuenta (ver `transporte-universal.ts`). */
export function esViaDeRelevo(texto: string | null | undefined): boolean {
  return typeof texto === "string" && /^rel[eé] por otra neurona/i.test(texto.trim());
}
