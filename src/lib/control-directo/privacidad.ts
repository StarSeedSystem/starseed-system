/**
 * Salida de datos: lista de destinos permitidos y modo «solo local» (FPR1221B), y «qué se envía y a
 * quién» por dato, capa y proveedor (`queSeEnvia`, FPR1221D; idea de `Disclosure.swift`).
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

import { POLITICAS_CAPA, receptoresDe, type AjustesControlDirecto, type CapaControl, type PoliticaCapa } from "./perfil";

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

// ── Qué se envía y a quién (FPR1221D) ─────────────────────────────────────────

export type DatoEnviado = "texto de la petición" | "tabla de elementos" | "pantalla" | "audio";
export type RolEnvio = CapaControl | "oido";

export interface CapaUsada {
  rol: RolEnvio;
  /**
   * Quién contesta, si se sabe: `vendor:modelo`, la fuente del enrutador o el motor del decisor
   * (Needle en la nube es `needle-nube`). Sin él se listan los que permite la política de la capa.
   */
  motor?: string;
  /** La capa recibe la imagen de la pantalla. El anclaje, siempre; el enrutador solo lleva texto. */
  vision?: boolean;
}

export interface EnvioDatos {
  dato: DatoEnviado;
  rol: RolEnvio;
  receptor: string;
  local: boolean;
}

export const NADA_SALE = "Nada sale de esta neurona";

/** Qué recibe cada capa y quién la atiende en local cuando no se sabe cuál de ellos será. */
const CAPA: Readonly<Record<RolEnvio, { datos: readonly DatoEnviado[]; local: string }>> = {
  reflejo: { datos: ["texto de la petición"], local: "El reflejo" },
  decisor: { datos: ["texto de la petición", "tabla de elementos"], local: "BitNet, Needle o Jev" },
  anclaje: { datos: ["texto de la petición", "pantalla"], local: "El anclaje" },
  planificador: { datos: ["texto de la petición", "tabla de elementos"], local: "Bonsai, Ollama, LM Studio o BitNet" },
  oido: { datos: ["audio"], local: "El oído local" },
};

const EN_FRASE: Readonly<Record<DatoEnviado, string>> = {
  "texto de la petición": "tu petición",
  "tabla de elementos": "los elementos de la pantalla",
  pantalla: "la imagen de la pantalla",
  audio: "tu voz",
};

/** Motores que corren en esta neurona. */
const LOCALES = new Map([
  ["needle-wasm", "Needle"], ["needle-servidor", "Needle"], ["bitnet", "BitNet"], ["jev", "Jev"], ["laya", "Laya"], ["bonsai", "Bonsai"],
  ["ollama", "Ollama"], ["ollama-local", "Ollama"], ["lmstudio", "LM Studio"], ["lmstudio-local", "LM Studio"], ["vllm", "vLLM"], ["local", "El decisor local"],
]);

/** Motores de fuera, por el nombre de quien recibe. Lo que no esté aquí sale con su propio id: nunca se calla. */
const DE_FUERA = new Map([
  ["starseed", "StarSeed (nube)"], ["astraura", "StarSeed (nube)"], ["astraura-158-nube", "StarSeed (nube)"], ["needle-nube", "StarSeed (Needle en la nube)"],
  ["starseed-privado", "StarSeed (servidores privados)"], ["astraura-158-malla", "StarSeed (servidores privados)"], ["servidor-ia-local", "StarSeed (tus nodos)"],
  ["openrouter", "OpenRouter"], ["gemini", "Google"], ["google", "Google"], ["groq", "Groq"], ["nvidia", "NVIDIA"], ["deepseek", "DeepSeek"],
  ["anthropic", "Anthropic"], ["claude", "Anthropic"], ["openai", "OpenAI"], ["openai-responses", "OpenAI"], ["vercel", "Vercel AI Gateway"],
  ["navegador", "el servicio de voz del navegador"],
]);

type Receptor = Pick<EnvioDatos, "receptor" | "local">;
const enCasa = (nombre: string): Receptor => ({ receptor: `${nombre} en esta neurona`, local: true });
const fuera = (receptor: string): Receptor => ({ receptor, local: false });

function receptorDeMotor(motor: string): Receptor {
  const id = motor.split(":")[0].trim().toLowerCase();
  const casa = LOCALES.get(id);
  if (casa) return enCasa(casa);
  return fuera(DE_FUERA.get(id.replace(/-(free|paid|nim)$/, "")) ?? (id || "un receptor sin identificar"));
}

/** Hasta dónde puede llegar una capa con estos ajustes (la misma cadena que arma `opcionesDeAjustes`). */
function receptoresPosibles(a: AjustesControlDirecto, rol: RolEnvio): Receptor[] {
  const r = [enCasa(CAPA[rol].local)];
  if (rol === "oido" || rol === "reflejo" || a.privacidad.soloLocal) return r;
  const alcanza = (p: PoliticaCapa): boolean => POLITICAS_CAPA.indexOf(a.capas[rol]) >= POLITICAS_CAPA.indexOf(p);
  if (alcanza("starseed")) r.push(fuera(rol === "decisor" ? "StarSeed (Needle en la nube)" : "StarSeed (nube y servidores privados)"));
  if (rol === "decisor") return r; // el decisor no tiene motores externos
  const aceptados = a.consentimiento.receptores;
  if (alcanza("externo") && aceptados.includes("externos-gratis")) r.push(fuera("OpenRouter, Google, Groq, NVIDIA u otro proveedor gratuito"));
  if (alcanza("pago") && aceptados.includes("externos-pago")) r.push(fuera("OpenAI, Anthropic u otro proveedor de pago"));
  return r;
}

/**
 * Filas «dato · capa · receptor» y la frase corta del orbe. La frase solo nombra lo que sale; si algún
 * receptor es una posibilidad (lo permite la política o lo decide el navegador), empieza por «Puede salir».
 */
export function queSeEnvia(a: AjustesControlDirecto, capas: readonly CapaUsada[]): { filas: EnvioDatos[]; frase: string } {
  const filas: EnvioDatos[] = [];
  const porReceptor = new Map<string, Set<string>>();
  let posible = false;
  for (const { rol, motor, vision } of capas) {
    const datos = new Set<DatoEnviado>([...CAPA[rol].datos, ...(vision ? (["pantalla"] as const) : [])]);
    for (const r of motor ? [receptorDeMotor(motor)] : receptoresPosibles(a, rol)) {
      for (const dato of datos) filas.push({ dato, rol, ...r });
      if (r.local) continue;
      posible ||= !motor || motor === "navegador";
      const dichos = porReceptor.get(r.receptor) ?? new Set<string>();
      datos.forEach((d) => dichos.add(EN_FRASE[d]));
      porReceptor.set(r.receptor, dichos);
    }
  }
  if (porReceptor.size === 0) return { filas, frase: NADA_SALE };
  const lista = new Intl.ListFormat("es", { type: "conjunction" });
  const salidas = [...porReceptor].map(([receptor, dichos]) => `${lista.format(dichos)} → ${receptor}`).join(" · ");
  return { filas, frase: posible ? `Puede salir: ${salidas}` : salidas[0].toUpperCase() + salidas.slice(1) };
}