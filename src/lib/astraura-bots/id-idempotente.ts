/**
 * Identificador idempotente para tareas de bots (BOT1214E · BKL1214).
 * Módulo PURO: sin red, sin disco, sin reloj.
 *
 * FNV-1a 128-bit en BigInt (sin dependencias externas).
 * idDeTarea(sesion, llamada) → 32 chars hex estable.
 * registrarEnvio(Map, sesion, llamada, crear) → id existente o crea y guarda.
 * Tope 5000 entradas: descarta la más antigua.
 */

const SEPARADOR = "\u0000";
const TOPE_INDICE = 5000;

/** FNV-1a 128-bit offset basis (two 64-bit halves). */
const FNV1A_128_OFFSET_BASIS_LOW = BigInt("0x6c62272e07bb0142");
const FNV1A_128_OFFSET_BASIS_HIGH = BigInt("0x85ebca6b4c67c9a6");

/** FNV-1a 128-bit prime (two 64-bit halves). */
const FNV1A_128_PRIME_LOW = BigInt("0x100000001b3");
const FNV1A_128_PRIME_HIGH = BigInt(0);

/** Hash FNV-1a 128-bit de un texto (UTF-8). Devuelve BigInt de 128 bits. */
export function fnv1a128(texto: string): bigint {
  let low = FNV1A_128_OFFSET_BASIS_LOW;
  let high = FNV1A_128_OFFSET_BASIS_HIGH;

  const bytes = new TextEncoder().encode(texto);
  for (const byte of bytes) {
    low ^= BigInt(byte);
    high ^= BigInt(0);

    const lowMult = (low * FNV1A_128_PRIME_LOW) & BigInt("0xffffffffffffffff");
    const highMult = (high * FNV1A_128_PRIME_LOW + (low * FNV1A_128_PRIME_HIGH)) & BigInt("0xffffffffffffffff");
    low = lowMult;
    high = highMult;
  }

  return (high << BigInt(64)) | low;
}

/** Convierte BigInt de 128 bits a 32 chars hex (minúsculas, sin 0x). */
function bigIntAHex128(valor: bigint): string {
  const hex = valor.toString(16).padStart(32, "0");
  return hex.slice(-32);
}

/** Clave compuesta para el índice: sesion + '\u0000' + llamada. */
function claveIndice(sesion: string, llamada: string): string {
  return sesion + SEPARADOR + llamada;
}

export type IndiceIdempotente = Map<string, string>;

export function idDeTarea(sesion: string, llamada: string): string {
  const clave = claveIndice(sesion, llamada);
  const hash = fnv1a128(clave);
  return bigIntAHex128(hash);
}

export function registrarEnvio(
  indice: IndiceIdempotente,
  sesion: string,
  llamada: string,
  crear: () => string,
): string {
  const clave = claveIndice(sesion, llamada);
  const existente = indice.get(clave);
  if (existente !== undefined) {
    return existente;
  }

  const nuevoId = crear();
  indice.set(clave, nuevoId);

  if (indice.size > TOPE_INDICE) {
    const primeraClave = indice.keys().next().value;
    if (primeraClave !== undefined) {
      indice.delete(primeraClave);
    }
  }

  return nuevoId;
}