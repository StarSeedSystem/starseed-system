/**
 * Identificador idempotente para tareas de bots (BKL1214 · BOT1214E).
 * Hash FNV-1a de 64 bits en BigInt, separador NUL evita colisiones.
 * Módulo PURO: sin red, sin disco, sin reloj.
 */

export type HashFn = (texto: string) => string;

/** FNV-1a 64-bit (BigInt) → 16 bytes = 32 chars hex. */
function fnv1a64(texto: string): string {
  let hash = BigInt("0xcbf29ce484222325");
  const prime = BigInt("0x100000001b3");
  const mask = BigInt("0xffffffffffffffff");
  for (let i = 0; i < texto.length; i++) {
    hash ^= BigInt(texto.charCodeAt(i));
    hash = (hash * prime) & mask;
  }
  return hash.toString(16).padStart(16, "0");
}

/** Hash por defecto: FNV-1a 64-bit repetido 2 veces para 32 chars. */
function hashPorDefecto(texto: string): string {
  const parte1 = fnv1a64(texto);
  const parte2 = fnv1a64(parte1 + "\u0000" + texto);
  return (parte1 + parte2).slice(0, 32);
}

const SEPARADOR = "\u0000";
const TOPE_INDICE = 5000;

/**
 * Genera un id estable de 32 chars hex a partir de sesión + llamada.
 * Misma entrada → mismo id. Separador evita colisiones 'a'+'bc' vs 'ab'+'c'.
 */
export function idDeTarea(sesion: string, llamada: string, hash?: HashFn): string {
  const entrada = sesion + SEPARADOR + llamada;
  const fn = hash ?? hashPorDefecto;
  return fn(entrada);
}

/**
 * Registra un envío idempotente en el índice.
 * Si ya existe, devuelve el id existente SIN llamar a crear.
 * Si no existe, llama a crear, guarda y devuelve.
 * Tope de 5000 entradas: se descarta la más antigua (FIFO).
 */
export function registrarEnvio(
  indice: Map<string, string>,
  sesion: string,
  llamada: string,
  crear: () => string,
): string {
  const clave = idDeTarea(sesion, llamada);
  const existente = indice.get(clave);
  if (existente !== undefined) return existente;

  const nuevoId = crear();
  indice.set(clave, nuevoId);

  if (indice.size > TOPE_INDICE) {
    const primeraClave = indice.keys().next().value;
    if (primeraClave !== undefined) indice.delete(primeraClave);
  }

  return nuevoId;
}
