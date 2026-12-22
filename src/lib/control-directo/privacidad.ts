/**
 * Salida de datos: lista de destinos permitidos y modo «solo local» (FPR1221B).
 *
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar):
 * `freefall/safety/egress.py` — `check(kind, spec, cfg)` y allowlist de proveedores/decisores.
 *
 * Reglas:
 * - Loopback (127.0.0.1, ::1, localhost) y malla propia siempre.
 * - Servidores StarSeed si alguna capa lo permite.
 * - Externos solo si su receptor está aceptado en consentimiento.
 * - Con `soloLocal` solo loopback y malla propia.
 */

import type { AjustesControlDirecto } from "./perfil";

const LOOPBACK_HOSTNAMES = ["127.0.0.1", "localhost", "[::1]", "::1"] as const;

/** Determina si un hostname es loopback (siempre permitido). */
function esLoopback(hostname: "localhost" | "127.0.0.1" | "::1" | "[::1]"): boolean {
  return LOOPBACK_HOSTNAMES.includes(hostname);
}

/** Extrae el hostname de una URL de forma segura. */
function extraerHostname(url: string): string | null {
  try {
    const u = new URL(url);
    return u.hostname;
  } catch {
    return null;
  }
}

/** ¿Es una URL de StarSeed (malla / cuenta / neurona)? */
function esDestinoStarSeed(hostname: string): boolean {
  if (!hostname) return false;
  const seedDomains = [
    "astraura",
    "starseed",
    "local",
    "127.0.0.1",
    "localhost",
    "[::1]",
    "::1",
  ];
  return seedDomains.some((d) => hostname.includes(d));
}

/** ¿Es una URL externa (no loopback, no StarSeed)? */
function esExterno(hostname: string): boolean {
  if (!hostname) return false;
  if (esLoopback(hostname)) return false;
  if (esDestinoStarSeed(hostname)) return false;
  return true;
}

/**
 * `urlPermitida(url, ajustes)`: determina si una URL está permitida según los ajustes.
 *
 * - Loopback (127.0.0.1, ::1, localhost) y la malla propia siempre.
 * - Servidores StarSeed si alguna capa lo permite.
 * - Externos solo si su receptor está aceptado en `consentimiento`.
 * - Con `soloLocal` solo loopback y malla propia.
 */
export function urlPermitida(url: string, ajustes: AjustesControlDirecto): boolean {
  const hostname = extraerHostname(url);
  if (!hostname) return false;

  const { soloLocal, consentimiento } = ajustes;

  // Con modo soloLocal: solo loopback y malla propia
  if (soloLocal) {
    if (esLoopback(hostname) || esDestinoStarSeed(hostname)) return true;
    return false;
  }

  // Loopback siempre permitido
  if (esLoopback(hostname)) return true;

  // Malla propia (StarSeed interna) siempre permitida
  if (esDestinoStarSeed(hostname)) return true;

  // Externos: solo si el receptor está en la lista aceptada del consentimiento
  const receptoresAceptados = new Set(consentimiento.receptores);
  const idReceptor = obtenerIdReceptor(hostname);
  return !!idReceptor && receptoresAceptados.has(idReceptor);
}

/** Extrae el id del receptor a partir de un hostname externo. */
function obtenerIdReceptor(hostname: string): string {
  // Mapeo de hosts comunes a ids de receptores (compatibles con test_egress_allowlist.py)
  const mapa: Record<string, string> = {
    "api.example.com": "externos-gratis",
    "openrouter.ai": "externos-gratis",
    "openai.com": "externos-pago",
    "anthropic.com": "externos-pago",
    "api.openai.com": "externos-pago",
    "127.0.0.1": "esta-neurona",
    "localhost": "esta-neurona",
  };
  // Buscar coincidencia exacta o parcial
  for (const [key, id] of Object.entries(mapa)) {
    if (hostname === key || hostname.includes(key)) return id;
  }
  // ID por defecto para externos no mapeados
  return "externos-gratis";
}

/**
 * `transporteVigilado(fetch, ajustes)`: envuelve un `fetch` y rechaza
 * (sin llamar) lo no permitido con un error claro.
 */
export function transporteVigilado(
  fetch: typeof fetch,
  ajustes: AjustesControlDirecto
): typeof fetch {
  return async (input: RequestInfo, init?: RequestInit): Promise<Response> => {
    const url = typeof input === "string" ? input : input.url;
    if (!urlPermitida(url, ajustes)) {
      throw new Error(
        `URL no permitida: ${url}. Consulte los ajustes de control directo y los receptores externos.`
      );
    }
    return fetch(input, init);
  };
}