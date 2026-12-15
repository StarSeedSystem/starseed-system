/**
 * Bots de Astraura · ID IDEMPOTENTE (BOT1214E).
 *
 * Hash sin dependencias externas (FNV-1a de 64 bits en BigInt).
 * `idDeTarea(sesion, llamada)` → cadena hex de 32 caracteres estable.
 * `registrarEnvio(indice, sesion, llamada, crear)` devuelve id existente o crea uno nuevo.
 * Tope de 5000 entradas en el índice (descarta la más antigua).
 */
export type HashFn = (texto: string) => bigint;

/** FNV-1a de 64 bits (BigInt). Constantes oficiales. */
export function fnv1a64(texto: string): bigint {
  let hash = BigInt("0xcbf29ce484222325");
  for (let i = 0; i < texto.length; i++) {
    hash ^= BigInt(texto.charCodeAt(i));
    hash = (hash * BigInt("0x100000001b3")) & BigInt("0xffffffffffffffff");
  }
  return hash;
}

/** Hash por defecto: FNV-1a de 64 bits. */
export const hashPorDefecto: HashFn = fnv1a64;

/**
 * Convierte un BigInt de 64 bits a cadena hex de 16 caracteres (sin prefijo, minúsculas,
 * relleno a la izquierda con ceros).
 */
function bigIntAHex16(n: bigint): string {
  return n.toString(16).padStart(16, "0");
}

/**
 * ID de tarea idempotente: 32 caracteres hex derivados de `sesion + '\u0000' + llamada`.
 * Mismo input → mismo id. El separador nulo evita colisiones 'a'+'bc' vs 'ab'+'c'.
 */
export function idDeTarea(sesion: string, llamada: string, hash: HashFn = hashPorDefecto): string {
  const combinada = sesion + "\u0000" + llamada;
  const h = hash(combinada);
  return bigIntAHex16(h) + bigIntAHex16(h >> BigInt(64));
}

/**
 * Registra un envío en el índice. Si ya existe, devuelve el id existente SIN llamar a `crear`.
 * Si no existe, llama a `crear()`, guarda el id y lo devuelve.
 * El índice tiene tope de 5000 entradas: al excederse, se descarta la más antigua (FIFO).
 */
export function registrarEnvio(
  indice: Map<string, string>,
  sesion: string,
  llamada: string,
  crear: () => string,
  hash: HashFn = hashPorDefecto,
): string {
  const id = idDeTarea(sesion, llamada, hash);
  const existente = indice.get(id);
  if (existente !== undefined) return existente;

  const nuevoId = crear();
  indice.set(id, nuevoId);

  if (indice.size > 5000) {
    const primeraClave = indice.keys().next().value;
    if (primeraClave !== undefined) indice.delete(primeraClave);
  }

  return nuevoId;
}
