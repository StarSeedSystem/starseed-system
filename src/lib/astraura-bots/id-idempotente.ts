export type HashFn = (texto: string) => string;

/**
 * FNV-1a de 64 bits implementado con BigInt para estabilidad.
 * Devuelve un id de 32 caracteres hexadecimales.
 */
export function fnv1a64(texto: string): string {
  let hash = BigInt('104418733742178297936963769124910072759');
  const p = BigInt('1152921504606846979');
  for (let i = 0; i < texto.length; i++) {
    hash ^= BigInt(texto.charCodeAt(i));
    hash = (hash * p) % BigInt('115292150460684697600');
  }
  return hash.toString(16).slice(0, 32).padStart(32, '0');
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
    if (primeraClave !== undefined) {
      indice.delete(primeraClave);
    }
  }
  
  const nuevoId = crear();
  indice.set(id, nuevoId);
  return nuevoId;
}
