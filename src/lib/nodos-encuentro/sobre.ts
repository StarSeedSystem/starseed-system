/**
 * sobre — sella lo que pasa por un nodo de encuentro para que el nodo no pueda leerlo (NEN1222D).
 * Contrato: `architecture/nodo-encuentro-1222.md` §3. AES-256-GCM con WebCrypto, IV de 12 bytes al azar y la sala como dato
 * asociado: un sobre copiado a otra sala no abre. Forma: base64url(iv ‖ cifrado). Nunca lanza: lo que no sirve es `null`.
 */
import { aBase64Url, deBase64Url } from "@/lib/estaciones/cripto-estacion";

/** El nodo reparte textos `{"t":"sob","c":"…"}` de hasta 64 000 caracteres: se deja sitio para la envoltura. */
export const MAX_SOBRE = 63_900;
const IV = 12;
const ETIQUETA = 16;

/** Clave nueva de 32 bytes en base64url. */
export function crearClaveSobre(): string {
  return aBase64Url(globalThis.crypto.getRandomValues(new Uint8Array(32)));
}

/** Bytes de un base64url escrito en su única forma válida: así, cambiar cualquier carácter cambia los bytes. */
function bytes(v: unknown): Uint8Array | null {
  if (typeof v !== "string" || !/^[A-Za-z0-9_-]+$/.test(v)) return null;
  try {
    const b = deBase64Url(v);
    return aBase64Url(b) === v ? b : null;
  } catch {
    return null;
  }
}

export function claveSobreValida(v: unknown): v is string {
  return bytes(v)?.length === 32;
}

async function importar(clave: string, uso: "encrypt" | "decrypt"): Promise<CryptoKey | null> {
  const b = bytes(clave);
  return b?.length === 32 ? globalThis.crypto.subtle.importKey("raw", b as BufferSource, { name: "AES-GCM" }, false, [uso]) : null;
}

const opciones = (iv: Uint8Array, sala: string) => ({ name: "AES-GCM", iv: iv as BufferSource, additionalData: new TextEncoder().encode(sala) });

/** Sella un texto. `null` si la clave no vale, si no cabe o si este medio no tiene WebCrypto. */
export async function sellarSobre(clave: string, sala: string, texto: string): Promise<string | null> {
  try {
    const k = await importar(clave, "encrypt");
    if (!k || texto.length > MAX_SOBRE) return null;
    const iv = globalThis.crypto.getRandomValues(new Uint8Array(IV));
    const cifrado = new Uint8Array(await globalThis.crypto.subtle.encrypt(opciones(iv, sala), k, new TextEncoder().encode(texto)));
    const todo = new Uint8Array(IV + cifrado.length);
    todo.set(iv);
    todo.set(cifrado, IV);
    const c = aBase64Url(todo);
    return c.length <= MAX_SOBRE ? c : null;
  } catch {
    return null;
  }
}

/** Abre un sobre. `null` si es de otra sala, de otra clave o está tocado: quien llama lo descarta en silencio. */
export async function abrirSobre(clave: string, sala: string, sobre: unknown): Promise<string | null> {
  try {
    if (typeof sobre !== "string" || sobre.length > MAX_SOBRE) return null;
    const b = bytes(sobre);
    const k = await importar(clave, "decrypt");
    if (!k || !b || b.length < IV + ETIQUETA) return null;
    return new TextDecoder().decode(await globalThis.crypto.subtle.decrypt(opciones(b.slice(0, IV), sala), k, b.slice(IV) as BufferSource));
  } catch {
    return null;
  }
}
