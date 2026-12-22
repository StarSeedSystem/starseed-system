/**
 * internet-gratuito/identidad-efimera — con qué nombre se habla con neuronas de OTRAS cuentas (INT1222-B · 2026-12-22).
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 * Contrato: `architecture/internet-gratuito-malla-1222.md` §2.5.
 *
 * La identidad de malla de siempre es estable: si se la diéramos a cualquiera que pase cerca, ese cualquiera podría
 * reconocer el aparato otro día y en otro sitio. Para el internet público cada arranque crea un par de claves NUEVO
 * que vive solo en memoria: el nombre público (`pub-…`) es la huella de esa clave y desaparece con ella.
 *
 * El sobre es el v2 de `mesh-identity` (firma de `{b, ts, nonce}`), así que lo verifica `unwrapSigned` sin código nuevo.
 */

import { fpOf } from "@/ai/astraura/mesh/mesh-identity";

export interface IdentidadEfimera {
  /** Nombre público en la malla de internet gratuito: `pub-` + huella. */
  id: string;
  /** Huella de la clave pública (la misma forma que `fpOf`). */
  huella: string;
  creada: number;
  /** Sobre v2 firmado con esta clave. Null si no se pudo. */
  firmar(cuerpo: unknown): Promise<unknown | null>;
}

const FORMA = /^pub-[A-Za-z0-9_-]{20}$/;

/** ¿Tiene forma de nombre público (propio, de un vecino o un alias)? */
export function esIdPublico(x: unknown): x is `pub-${string}` {
  return typeof x === "string" && FORMA.test(x);
}

/** El nombre público de una huella (`id:` + 20 caracteres). Null si la huella no sirve. */
export function idPublicoDeHuella(huella: string | undefined | null): string | null {
  const id = typeof huella === "string" && huella.startsWith("id:") ? `pub-${huella.slice(3)}` : "";
  return esIdPublico(id) ? id : null;
}

function b64url(b: Uint8Array): string {
  let s = "";
  for (const x of b) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Un nombre con la forma de los públicos pero al azar: el alias con el que se nombra a una neurona mía ante extraños. */
export function aliasPublico(): string {
  return `pub-${b64url(globalThis.crypto.getRandomValues(new Uint8Array(15)))}`;
}

/** Crea una identidad nueva. La clave privada no se puede exportar ni se guarda. Null sin WebCrypto. */
export async function crearIdentidadEfimera(ahora: () => number = () => Date.now()): Promise<IdentidadEfimera | null> {
  try {
    const sutil = globalThis.crypto.subtle;
    const par = (await sutil.generateKey({ name: "ECDSA", namedCurve: "P-256" }, false, ["sign", "verify"])) as CryptoKeyPair;
    const pub = await sutil.exportKey("jwk", par.publicKey);
    const huella = await fpOf(pub);
    const id = idPublicoDeHuella(huella);
    if (!id) return null;
    return {
      id,
      huella,
      creada: ahora(),
      async firmar(cuerpo) {
        try {
          const b = cuerpo ?? null;
          const ts = ahora();
          const nonce = b64url(globalThis.crypto.getRandomValues(new Uint8Array(12)));
          const firma = await sutil.sign({ name: "ECDSA", hash: "SHA-256" }, par.privateKey, new TextEncoder().encode(JSON.stringify({ b, ts, nonce })));
          return { v: 2, b, ts, nonce, s: b64url(new Uint8Array(firma)), k: pub, f: huella };
        } catch {
          return null;
        }
      },
    };
  } catch {
    return null;
  }
}
