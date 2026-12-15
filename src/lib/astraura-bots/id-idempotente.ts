export type HashFn = (texto: string) => string;

/**
 * FNV-1a de 64 bits implementado con BigInt para estabilidad.
 * Devuelve un id de 32 caracteres hexadecimales.
 */
export function fnv1a64(texto: string): string {
  let hash = 0xcbf29ce484222325n;
  const p = 0x100000001b3n;
  for (let i = 0; i < texto.length; i++) {
    hash ^= BigInt(texto.charCodeAt(i));
    hash = (hash * p) % 0x10000000000000000n;
  }
  return hash.toString(16).padStart(16, '0') + '0000000000000000'; // Expandir a 32 caracteres
}

export function idDeTarea(sesion: string, llamada: string, hash: HashFn = fnv1a64): string {
  return hash(sesion + '\u0000' + llamada);
}

export function registrarEnvio(
  indice: Map<string, string>,
  sesion: string,
  llamada: string,
  crear: () => string,
): string {
  const id = idDeTarea(sesion, llamada);
  if (indice.has(id)) {
    return indice.get(id)!;
  }
  
  if (indice.size >= 5000) {
    const primeraClave = indice.keys().next().value;
    indice.delete(primeraClave);
  }
  
  const nuevoId = crear();
  indice.set(id, nuevoId);
  return nuevoId;
}
