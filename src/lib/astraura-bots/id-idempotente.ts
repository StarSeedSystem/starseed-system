/**
 * Identificador idempotente para tareas de bots (BOT1214 · P9).
 * Módulo puro: sin dependencias externas, sin reloj propio, sin red ni disco.
 * Genera IDs hexadecimales estables derivados de sesión + llamada.
 */

const SEPARADOR = "\u0000";
const LONGITUD_ID = 32;

export type HashFunc = (texto: string) => string;

export function idDeTarea(sesion: string, llamada: string, hashFn: HashFunc = fnv1aHex): string {
  const texto = `${sesion}${SEPARADOR}${llamada}`;
  return hashFn(texto);
}

export interface RelojMock {
  ahora: () => number;
}

export interface AlmacenMock {
  indice: Map<string, string>;
}

export const relojMock: RelojMock = {
  ahora: () => Date.now(),
};

export const almacenMock: AlmacenMock = {
  indice: new Map<string, string>(),
};

export function registrarEnvio(
  indice: Map<string, string>,
  sesion: string,
  llamada: string,
  crear: () => string,
): string {
  const clave = `${sesion}${SEPARADOR}${llamada}`;

  if (indice.has(clave)) {
    return indice.get(clave)!;
  }

  const nuevoId = crear();
  if (indice.size >= 5000) {
    const primerElemento = indice.keys().next();
    if (!primerElemento.done) {
      indice.delete(primerElemento.value);
    }
  }
  indice.set(clave, nuevoId);
  return nuevoId;
}

function fnv1aHex(texto: string): string {
  let h = 0xcbf29ce484222325 | 0;
  const offset = 0x100000001b3 | 0;

  for (let i = 0; i < texto.length; i++) {
    h ^= texto.charCodeAt(i);
    h = Math.imul(h, offset) | 0;
  }

  const hex = new Uint32Array([h | 0, 0, 0, 0]).reduce((acc, v) => acc + v.toString(16).padStart(8, "0"), "");
  return hex.padStart(LONGITUD_ID, "0");
}