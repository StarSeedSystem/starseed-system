/**
 * Reglas de contraseña y aviso de contraseña filtrada.
 *
 * La comprobación usa k-anonimato (Have I Been Pwned): del dispositivo salen SOLO los
 * 5 primeros caracteres del SHA-1. El servicio devuelve todos los hashes que empiezan
 * igual y la comparación se hace aquí. Ni la contraseña ni su hash completo se envían
 * ni se registran. SHA-1 es lo que pide ese servicio; no se usa para guardar nada.
 */

export const MIN_CONTRASENA = 10;

const URL_RANGO = "https://api.pwnedpasswords.com/range/";
const LARGO_PREFIJO = 5;
const TOPE_MS = 4000;

/** Problemas de la contraseña, en español para la interfaz. Lista vacía si vale. */
export function problemasContrasena(clave: string): string[] {
  const problemas: string[] = [];
  if (clave.length < MIN_CONTRASENA) {
    problemas.push(`Usa al menos ${MIN_CONTRASENA} caracteres.`);
  }
  if (!/\p{L}/u.test(clave) || !/\d/.test(clave)) {
    problemas.push("Mezcla letras y números.");
  }
  return problemas;
}

/** SHA-1 del texto (UTF-8) en hexadecimal y mayúsculas. */
export async function sha1Hex(texto: string): Promise<string> {
  const resumen = await globalThis.crypto.subtle.digest("SHA-1", new TextEncoder().encode(texto));
  return Array.from(new Uint8Array(resumen), (byte) => byte.toString(16).padStart(2, "0"))
    .join("")
    .toUpperCase();
}

/** Veces que aparece el sufijo en un cuerpo de líneas `SUFIJO:VECES`; 0 si no está. */
export function vecesEnRango(cuerpo: string, sufijo: string): number {
  const buscado = sufijo.toUpperCase();
  for (const linea of cuerpo.split(/\r?\n/)) {
    const [candidato, veces = ""] = linea.trim().split(":");
    if (candidato.toUpperCase() === buscado) {
      return Number.parseInt(veces, 10) || 0;
    }
  }
  return 0;
}

/**
 * Veces que la contraseña aparece en filtraciones conocidas, o `null` si no se pudo saber
 * (sin red, estado distinto de 200, más de 4 s o navegador sin cifrado disponible).
 * Con `null` no se bloquea a nadie: es una ayuda, no una puerta.
 */
export async function vecesFiltrada(
  clave: string,
  pedir: typeof fetch = globalThis.fetch,
): Promise<number | null> {
  const control = new AbortController();
  const reloj = setTimeout(() => control.abort(), TOPE_MS);
  try {
    const hash = await sha1Hex(clave);
    const respuesta = await pedir(URL_RANGO + hash.slice(0, LARGO_PREFIJO), {
      headers: { "Add-Padding": "true" },
      signal: control.signal,
    });
    if (respuesta.status !== 200) return null;
    // El reloj sigue en marcha: el tope cubre también la lectura del cuerpo.
    return vecesEnRango(await respuesta.text(), hash.slice(LARGO_PREFIJO));
  } catch {
    // Sin registrar el error a propósito: nada de la contraseña llega a un registro.
    return null;
  } finally {
    clearTimeout(reloj);
  }
}
