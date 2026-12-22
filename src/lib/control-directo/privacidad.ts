/**
 * Salida de datos: lista de destinos permitidos y modo «solo local» (FPR1221B).
 *
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar):
 * `freefall/safety/egress.py` — `check(kind, spec, cfg)` y allowlist de proveedores/decisores.
 *
 * Reglas:
 * - Loopback (127.0.0.1, ::1, localhost) siempre.
 * - Fuera de esta máquina, solo https.
 * - Servidores StarSeed si alguna capa lo permite.
 * - Externos solo si su receptor está aceptado en consentimiento.
 * - Con `privacidad.soloLocal`, solo loopback.
 * - Pendiente: la malla propia no tiene lista de direcciones aquí; por `fetch` cuenta como externa.
 */

import { receptoresDe, type AjustesControlDirecto } from "./perfil";

const LOOPBACK = new Set(["127.0.0.1", "localhost", "[::1]"]);
/** Nombres exactos: un host que solo «contiene» la palabra starseed no es de casa. */
const SERVIDORES_STARSEED = new Set(["starseed-os.vercel.app", "astraura.vercel.app"]);

/** `urlPermitida(url, ajustes)`: ¿puede salir una petición a esta URL con estos ajustes? */
export function urlPermitida(url: string, ajustes: AjustesControlDirecto): boolean {
  const origen = globalThis.location?.origin;
  let u: URL;
  try {
    u = new URL(url, origen); // una ruta relativa va al servidor de la propia página
  } catch {
    return false;
  }

  // Loopback siempre permitido
  if (LOOPBACK.has(u.hostname)) return true;

  // Fuera de esta máquina: nunca en claro, y nada con «solo local»
  if (u.protocol !== "https:" || ajustes.privacidad.soloLocal) return false;

  // Servidores StarSeed (y el de la propia página): si alguna capa lo permite
  if (SERVIDORES_STARSEED.has(u.hostname) || u.origin === origen) {
    return receptoresDe(ajustes).some((r) => r.id === "starseed");
  }

  // Externos: solo si el receptor está en la lista aceptada del consentimiento
  return ajustes.consentimiento.receptores.includes(obtenerIdReceptor(u.hostname));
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
    "ai-gateway.vercel.sh": "externos-pago",
  };
  // El dominio exacto o un subdominio suyo
  for (const [key, id] of Object.entries(mapa)) {
    if (hostname === key || hostname.endsWith(`.${key}`)) return id;
  }
  // ID por defecto para externos no mapeados
  return "externos-gratis";
}

/**
 * `transporteVigilado(fetch, ajustes)`: envuelve un `fetch` y rechaza
 * (sin llamar) lo no permitido con un error claro.
 */
export function transporteVigilado(
  transporte: typeof globalThis.fetch,
  ajustes: AjustesControlDirecto
): typeof globalThis.fetch {
  return async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (!urlPermitida(url, ajustes)) {
      throw new Error(
        `URL no permitida: ${url}. Consulte los ajustes de control directo y los receptores externos.`
      );
    }
    return transporte(input, init);
  };
}