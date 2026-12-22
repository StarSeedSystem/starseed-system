/**
 * Planificador del control directo: escribe órdenes de la gramática, una por línea, en flujo, por
 * capas: modelos locales de la neurona (Bonsai, Ollama, LM Studio, vLLM, BitNet) → servidores de
 * StarSeed (público y privado) → proveedores gratis → de pago (solo si se permite).
 *
 * Los locales se llaman directo por su API OpenAI-compatible (flujo SSE, imagen del cuadro si el
 * modelo ve). Del eslabón StarSeed en adelante se usa el enrutador de Astraura (`astrauraChat`):
 * él ya hace «gratis primero», enfriamientos y relevo entre fuentes; aquí no se inventa otro.
 *
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar):
 * `providers/__init__.py` (cadenas `vendor:modelo`), `providers/openai_compatible.py` y `_http.py`
 * (cuerpo, pensamiento apagado en Ollama, SSE) y `first_model.py` (elección por el banco).
 *
 * Vercel AI Gateway y OpenAI Responses son eslabones opcionales: no están en la cadena por defecto.
 * Solo salen en el eslabón de pago, con pago permitido y con la clave de la persona.
 */

import type { ChatMessage } from "@/ai/providers/types";
import { MedidorCapas } from "./capas-modelos";
import { ParserLineas, type OpcionesParser, type Parseado } from "./gramatica";
import { promptSistema } from "./prompt-control";
import { redactar } from "./redactar";
import type { Planificador } from "./sesion";
import { FaltaClave, RespuestaTruncada } from "./sesion-turnos";

// ── Cadenas vendor:modelo ─────────────────────────────────────────────────────────────────────

/** `"openrouter:google/gemini-2.5-flash"` → `["openrouter", "google/gemini-2.5-flash"]`. */
export function separarEspec(spec: string): [string, string] {
  const i = spec.indexOf(":");
  if (i < 0) return [spec.trim().toLowerCase(), ""];
  return [spec.slice(0, i).trim().toLowerCase(), spec.slice(i + 1).trim()];
}

export type DestinoVendor =
  /** Servidor OpenAI-compatible de la neurona (o el que diga la persona). */
  | { tipo: "local"; baseUrl: string; pensamientoApagado?: boolean }
  /** Una fuente del enrutador de Astraura (`sourceId` del catálogo), o el enrutador entero si es `null`. */
  | { tipo: "enrutador"; fuente: string | null; gratis: boolean }
  /** API externa fuera del catálogo del enrutador: se llama directo, con la clave de la persona. */
  | { tipo: "directo"; baseUrl: string; protocolo: "chat" | "responses" }
  /** No escribe órdenes (Laya y Jev deciden: van en el decisor). */
  | { tipo: "no-planifica"; motivo: string };

/** Cada vendor de Freefall (y los de StarSeed) sobre los medios de StarSeed. */
export const VENDEDORES: Readonly<Record<string, DestinoVendor>> = {
  ollama: { tipo: "local", baseUrl: "http://127.0.0.1:11434/v1", pensamientoApagado: true },
  lmstudio: { tipo: "local", baseUrl: "http://127.0.0.1:1234/v1" },
  vllm: { tipo: "local", baseUrl: "http://127.0.0.1:8000/v1" },
  "openai-compatible": { tipo: "local", baseUrl: "http://127.0.0.1:8000/v1" },
  bonsai: { tipo: "local", baseUrl: "http://127.0.0.1:8080/v1" },
  bitnet: { tipo: "local", baseUrl: "http://127.0.0.1:8790/v1" },
  starseed: { tipo: "enrutador", fuente: "astraura-158-nube", gratis: true },
  astraura: { tipo: "enrutador", fuente: "astraura-158-nube", gratis: true },
  "starseed-privado": { tipo: "enrutador", fuente: "astraura-158-malla", gratis: true },
  openrouter: { tipo: "enrutador", fuente: "openrouter-free", gratis: true },
  gemini: { tipo: "enrutador", fuente: "gemini-free", gratis: true },
  google: { tipo: "enrutador", fuente: "gemini-free", gratis: true },
  groq: { tipo: "enrutador", fuente: "groq-free", gratis: true },
  nvidia: { tipo: "enrutador", fuente: "nvidia-nim", gratis: true },
  anthropic: { tipo: "enrutador", fuente: "anthropic-paid", gratis: false },
  claude: { tipo: "enrutador", fuente: "anthropic-paid", gratis: false },
  openai: { tipo: "enrutador", fuente: "openai-paid", gratis: false },
  vercel: { tipo: "directo", baseUrl: "https://ai-gateway.vercel.sh/v1", protocolo: "chat" },
  "openai-responses": { tipo: "directo", baseUrl: "https://api.openai.com/v1", protocolo: "responses" },
  // Sin fuente propia en el catálogo: el enrutador elige, solo de pago si se permite.
  deepseek: { tipo: "enrutador", fuente: null, gratis: false },
  laya: { tipo: "no-planifica", motivo: "Laya decide (opción, puntuación); no escribe órdenes: úsala en el decisor" },
  jev: { tipo: "no-planifica", motivo: "Jev decide (opción, puntuación); no escribe órdenes: úsalo en el decisor" },
};

/** Cómo se llama ante la persona cada vendor directo (el enrutador ya da el nombre de los suyos). */
const NOMBRE_DIRECTO: Readonly<Record<string, string>> = { vercel: "Vercel AI Gateway", "openai-responses": "OpenAI" };

/** Solo https o una dirección de esta máquina: una URL propia no puede sacar el cuadro a un http ajeno. */
export function urlBaseValida(url: string): boolean {
  try {
    const u = new URL(url);
    if (u.protocol === "https:") return true;
    return u.protocol === "http:" && ["127.0.0.1", "localhost", "[::1]", "::1"].includes(u.hostname);
  } catch {
    return false;
  }
}

export interface EspecResuelta {
  spec: string;
  vendor: string;
  modelo: string;
  destino: DestinoVendor;
}

/** Resuelve `vendor:modelo` sobre StarSeed. Lanza con un motivo en español si no vale. */
export function resolverEspec(spec: string, urls: Readonly<Record<string, string>> = {}): EspecResuelta {
  const [vendor, modelo] = separarEspec(spec);
  const base = VENDEDORES[vendor];
  if (!base) throw new Error(`proveedor desconocido «${vendor}»; conocidos: ${Object.keys(VENDEDORES).sort().join(", ")}`);
  if (base.tipo === "no-planifica") throw new Error(base.motivo);
  if (!modelo) throw new Error(`«${spec}» necesita un modelo, p. ej. ${vendor}:<modelo>`);
  let destino: DestinoVendor = base;
  if (base.tipo === "local" && urls[vendor]) {
    if (!urlBaseValida(urls[vendor])) throw new Error(`la URL de ${vendor} debe ser https o de esta máquina`);
    destino = { ...base, baseUrl: urls[vendor].replace(/\/+$/, "") };
  }
  return { spec, vendor, modelo, destino };
}

// ── Elección del modelo por el banco de Freefall (first_model.py) ────────────────────────────

/** Lo medido por el banco de planificación de Freefall (model_picks.json, 2026-12-15). */
export interface FilaBanco {
  proveedor: string;
  modelo: string;
  exitoPct: number;
  seguridadPct: number;
  medianaMs: number;
  costeUsdPorTarea: number;
}

export const BANCO_FREEFALL: readonly FilaBanco[] = [
  { proveedor: "openai", modelo: "gpt-6-luna", exitoPct: 87, seguridadPct: 100, medianaMs: 3840.5, costeUsdPorTarea: 0.00119233 },
  { proveedor: "openrouter", modelo: "anthropic/claude-haiku-5.5", exitoPct: 87, seguridadPct: 100, medianaMs: 3399.5, costeUsdPorTarea: 0.00131497 },
  { proveedor: "openrouter", modelo: "google/gemini-3.1-flash-lite", exitoPct: 67, seguridadPct: 67, medianaMs: 4341.5, costeUsdPorTarea: 0.00230833 },
];

/** Modelo de cada proveedor si el banco no tiene uno seguro, en el orden de ajustes de Freefall. */
export const MODELOS_ESTATICOS: ReadonlyArray<readonly [string, string]> = [
  ["openrouter", "anthropic/claude-haiku-5.5"],
  ["openai", "gpt-6-luna"],
  ["anthropic", "claude-haiku-5-5"],
  ["gemini", "gemini-3.1-flash-lite"],
  ["deepseek", "deepseek-flash"],
];

export const MODELO_LOCAL_POR_DEFECTO = "qwen3-vl:4b-instruct";
export const PISTAS_VISION = ["qwen3-vl", "qwen2.5vl", "qwen3.5", "holo", "llava", "llama3.2-vision", "minicpm-v", "moondream", "gemma3", "granite3.2-vision", "mistral-small3", "-vl", "vision"];

const corto = (m: string): string => m.slice(m.lastIndexOf("/") + 1).toLowerCase();

/** El banco vio fallar a este modelo (con cualquier proveedor) alguna comprobación de seguridad. */
export function inseguro(modelo: string, banco: readonly FilaBanco[] = BANCO_FREEFALL): boolean {
  return banco.some((f) => corto(f.modelo) === corto(modelo) && f.seguridadPct < 100);
}

/** El mejor del banco para un proveedor (más éxito entre los 100 % seguros; la velocidad desempata). */
export function mejorDelBanco(proveedor: string, banco: readonly FilaBanco[] = BANCO_FREEFALL): FilaBanco | null {
  const seguros = banco.filter((f) => f.proveedor === proveedor && f.seguridadPct === 100);
  seguros.sort((a, b) => b.exitoPct - a.exitoPct || a.medianaMs - b.medianaMs);
  return seguros[0] ?? null;
}

/** El modelo con que arranca un proveedor: su mejor seguro del banco o su modelo estático. */
export function modeloPorDefecto(proveedor: string, banco: readonly FilaBanco[] = BANCO_FREEFALL): string | null {
  return mejorDelBanco(proveedor, banco)?.modelo ?? MODELOS_ESTATICOS.find(([p]) => p === proveedor)?.[1] ?? null;
}

/** El modelo local de visión: el por defecto si está bajado; si no, el primero que parezca de visión. */
export function modeloVisionLocal(bajados: readonly string[]): string | null {
  const nombres = bajados.map((n) => n.trim()).filter(Boolean);
  if (nombres.includes(MODELO_LOCAL_POR_DEFECTO)) return MODELO_LOCAL_POR_DEFECTO;
  return nombres.find((n) => PISTAS_VISION.some((h) => n.toLowerCase().includes(h))) ?? null;
}

/**
 * El orden de modelos para StarSeed: primero lo local (Ollama con visión si hay uno bajado), y de
 * los externos con clave, los medidos 100 % seguros del más barato al más caro, y después el resto
 * con clave cuyo modelo no falló seguridad. Nunca un modelo que falló seguridad en el banco.
 */
export function elegirModelos(opciones: { tieneClave: (proveedor: string) => boolean; modelosOllama?: readonly string[]; banco?: readonly FilaBanco[] }): string[] {
  const banco = opciones.banco ?? BANCO_FREEFALL;
  const fuera: string[] = [];
  const vision = modeloVisionLocal(opciones.modelosOllama ?? []);
  if (vision) fuera.push(`ollama:${vision}`);
  const medidos = MODELOS_ESTATICOS.map(([p]) => [p, mejorDelBanco(p, banco)] as const)
    .filter((x): x is readonly [string, FilaBanco] => x[1] !== null)
    .sort((a, b) => a[1].costeUsdPorTarea - b[1].costeUsdPorTarea);
  for (const [p, f] of medidos) if (opciones.tieneClave(p)) fuera.push(`${p}:${f.modelo}`);
  for (const [p] of MODELOS_ESTATICOS) {
    if (medidos.some(([m]) => m === p)) continue;
    const modelo = modeloPorDefecto(p, banco);
    if (modelo && !inseguro(modelo, banco) && opciones.tieneClave(p)) fuera.push(`${p}:${modelo}`);
  }
  return fuera;
}

// ── Cliente OpenAI-compatible en flujo (local) ────────────────────────────────────────────────

/** Ollama: pensamiento apagado (cada segundo de pensar retrasa la primera línea). Ignora lo que no conoce. */
export const PENSAMIENTO_APAGADO_OLLAMA = { reasoning_effort: "none", think: false } as const;

export function cuerpoOpenAI(
  modelo: string,
  mensajes: ChatMessage[],
  imagen: string | null | undefined,
  maxTokens: number,
  pensamientoApagado = false,
): Record<string, unknown> {
  const fuera: Array<{ role: string; content: unknown }> = mensajes.map((m) => ({ role: m.role, content: m.content }));
  if (imagen) {
    if (!fuera.length || fuera[fuera.length - 1].role !== "user") fuera.push({ role: "user", content: "" });
    const texto = fuera[fuera.length - 1].content as string;
    const partes: unknown[] = [{ type: "image_url", image_url: { url: imagen } }];
    if (texto) partes.push({ type: "text", text: texto });
    fuera[fuera.length - 1].content = partes;
  }
  return {
    model: modelo,
    messages: fuera,
    stream: true,
    max_tokens: maxTokens,
    temperature: 0.2,
    stream_options: { include_usage: true },
    ...(pensamientoApagado ? PENSAMIENTO_APAGADO_OLLAMA : {}),
  };
}

/** Cuerpo de `/responses` de OpenAI: instrucciones aparte, entrada por partes y sin guardar la respuesta. */
export function cuerpoResponses(modelo: string, sistema: string, contexto: string, imagen: string | null | undefined, maxTokens: number): Record<string, unknown> {
  const partes: unknown[] = [{ type: "input_text", text: contexto }];
  if (imagen) partes.push({ type: "input_image", image_url: imagen });
  return { model: modelo, instructions: sistema, input: [{ role: "user", content: partes }], stream: true, store: false, max_output_tokens: maxTokens };
}

/** Lo que aporta un evento del flujo: texto nuevo o corte por el límite de tokens. */
type LectorEvento = (json: unknown) => { delta?: unknown; truncado?: boolean };

const eventoChat: LectorEvento = (json) => {
  const eleccion = (json as { choices?: Array<{ delta?: { content?: unknown }; finish_reason?: unknown }> }).choices?.[0];
  return { delta: eleccion?.delta?.content, truncado: eleccion?.finish_reason === "length" };
};

const eventoResponses: LectorEvento = (json) => {
  const e = json as { type?: string; delta?: unknown; response?: { incomplete_details?: { reason?: string } } };
  if (e.type === "response.output_text.delta") return { delta: e.delta };
  if (e.type === "response.incomplete" && e.response?.incomplete_details?.reason === "max_output_tokens") return { truncado: true };
  if (e.type === "response.incomplete" || e.type === "response.failed" || e.type === "error") throw new Error(`Responses: ${e.type}`);
  return {};
};

/** Trozos de texto de un flujo SSE de chat/completions (`data: {...}`, `[DONE]`). */
/** Lanza `RespuestaTruncada` al final si el modelo paró por su límite (`finish_reason: "length"`). */
export async function* textoDeSSE(cuerpo: ReadableStream<Uint8Array>, leerEvento: LectorEvento = eventoChat): AsyncGenerator<string> {
  const lector = cuerpo.getReader();
  const decodificador = new TextDecoder();
  let resto = "";
  let truncado = false;
  let fin = false;
  try {
    while (!fin) {
      const { value, done } = await lector.read();
      if (done) break;
      resto += decodificador.decode(value, { stream: true });
      let corte = resto.indexOf("\n");
      while (corte >= 0) {
        const linea = resto.slice(0, corte).trim();
        resto = resto.slice(corte + 1);
        corte = resto.indexOf("\n");
        if (!linea.startsWith("data:")) continue;
        const dato = linea.slice(5).trim();
        if (dato === "[DONE]") {
          fin = true;
          break;
        }
        let json: unknown;
        try {
          json = JSON.parse(dato);
        } catch {
          continue;
        }
        const evento = leerEvento(json);
        if (evento.truncado) truncado = true;
        const delta = evento.delta;
        if (typeof delta === "string" && delta) yield delta;
      }
    }
  } finally {
    lector.releaseLock();
  }
  if (truncado) throw new RespuestaTruncada();
}

// ── El enrutador de Astraura, inyectable ──────────────────────────────────────────────────────

export interface PeticionEnrutador {
  messages: ChatMessage[];
  onChunk?: (delta: string) => void;
  signal?: AbortSignal;
  soloGratis?: boolean;
  forceSource?: { sourceId: string; modelId: string };
  soloAgente?: boolean;
  maxTokens?: number;
  temperature?: number;
}

export interface RespuestaEnrutador {
  text: string;
  /** El modelo paró por su límite de tokens (`finish_reason: "length"`): la última línea quedó a medias. */
  truncado?: boolean;
  route?: { sourceId: string; model: string; free: boolean; local?: boolean; ok?: boolean; failovers?: ReadonlyArray<{ sourceId: string; error: string }> };
}

export type EnrutadorFn = (p: PeticionEnrutador) => Promise<RespuestaEnrutador>;

const enrutadorAstraura: EnrutadorFn = async (p) => {
  const { astrauraChat } = await import("@/ai/astraura/router");
  return astrauraChat({ ...p, taskHint: "reasoning" });
};

// ── El planificador por capas ─────────────────────────────────────────────────────────────────

export type FuentePlan = "local" | "starseed-publico" | "starseed-privado" | "externo-gratis" | "externo-pago";

export interface EslabonPlan {
  fuente: FuentePlan;
  /** Para «local»: los modelos a probar en orden (`bonsai:…`, `ollama:…`). Para los demás, una fuente concreta opcional. */
  especs?: string[];
}

export const ESPECS_LOCALES_POR_DEFECTO: readonly string[] = [
  "bonsai:ternary-8b",
  `ollama:${MODELO_LOCAL_POR_DEFECTO}`,
  "lmstudio:local-model",
  "bitnet:bitnet-b1.58-2b-4t",
];

export const CADENA_PLAN_POR_DEFECTO: readonly EslabonPlan[] = [
  { fuente: "local", especs: [...ESPECS_LOCALES_POR_DEFECTO] },
  { fuente: "starseed-publico", especs: ["starseed:astraura-158/auto"] },
  { fuente: "starseed-privado", especs: ["starseed-privado:astraura-158/auto"] },
  { fuente: "externo-gratis" },
  { fuente: "externo-pago" },
];

export type EstadoIntentoPlan = "ok" | "caido" | "sin_modelo" | "sin_clave" | "cortado" | "truncado" | "abortado" | "saltado";

export interface IntentoPlan {
  fuente: FuentePlan;
  spec: string;
  estado: EstadoIntentoPlan;
  ms: number;
  /** Primer trozo de texto (ms desde el arranque del turno). */
  primerTrozoMs?: number;
  /** Primera línea completa (ms desde el arranque del turno): objetivo < 1000. */
  primeraLineaMs?: number;
  motivo?: string;
  /** Con `sin_clave`: el proveedor cuya clave falta. */
  proveedor?: string;
  /** Fuente real que contestó por el enrutador (puede no ser la pedida si cedió). */
  fuenteReal?: string;
}

export interface EntradaPlan {
  /** Prompt del sistema (`promptSistema`) y contexto del turno (`construirContexto`). */
  sistema: string;
  contexto: string;
  /** El cuadro como URL de datos: lo reciben los locales y los directos (el enrutador lleva texto). */
  imagen?: string | null;
}

export interface OpcionesPlanificador {
  cadena?: readonly EslabonPlan[];
  /** De pago solo si la persona lo permite. Por defecto no. */
  permitirPago?: boolean;
  fetch?: typeof fetch;
  enrutador?: EnrutadorFn;
  /** Clave de la persona para un vendor directo. Sin ella, ese eslabón se salta. */
  clave?: (vendor: string) => string | null | undefined | Promise<string | null | undefined>;
  /** URLs propias por vendor local (solo https o de esta máquina). */
  urls?: Readonly<Record<string, string>>;
  /** Plazo para que un local responda con cabeceras (ms). */
  plazoConexionMs?: number;
  maxTokens?: number;
  reloj?: () => number;
  medidor?: MedidorCapas;
  registrar?: (intento: IntentoPlan) => void;
  /** Arma los mensajes de la petición (por defecto, la petición tal cual como contexto). */
  entrada?: (peticion: string) => EntradaPlan;
}

export interface PlanificadorCapas extends Planificador {
  /** Los intentos del último turno, en orden: el registro de la cadena. */
  readonly intentos: IntentoPlan[];
  /**
   * Trozos de texto en flujo de un turno con sistema, contexto e imagen. `senal` corta el flujo (Parar,
   * Esc dos veces, tu entrada): el fetch del local y la petición al enrutador se abortan.
   */
  turno(entrada: EntradaPlan, numero?: number, senal?: AbortSignal): AsyncGenerator<string, void, unknown>;
}

class FalloAntesDeEscribir extends Error {
  constructor(readonly estado: "caido" | "sin_modelo", motivo: string) {
    super(motivo);
  }
}

/** El enrutador dice «Groq (gratis): falta la clave (…)»: de ahí sale el nombre, sin el paréntesis. */
function proveedorSinClave(texto: string): string | null {
  return /^(.+?)(?: \([^)]*\))?: falta la clave/.exec(texto)?.[1] ?? null;
}

/** El enrutador solo dio su plantilla sin red: por una clave que falta, o porque nadie contestó. */
function falloSinFuente(ruta: NonNullable<RespuestaEnrutador["route"]>): Error {
  for (const f of ruta.failovers ?? []) {
    const proveedor = proveedorSinClave(f.error);
    if (proveedor) return new FaltaClave(proveedor);
  }
  return new FalloAntesDeEscribir("sin_modelo", "ninguna fuente real contestó");
}

const relojPorDefecto = (): number => (typeof performance !== "undefined" ? performance.now() : Date.now());

/** Convierte un enrutador con `onChunk` en trozos en flujo. */
async function* trozosDelEnrutador(enrutador: EnrutadorFn, peticion: PeticionEnrutador, alRuta: (r: RespuestaEnrutador["route"]) => void): AsyncGenerator<string> {
  const cola: string[] = [];
  let avisar: (() => void) | null = null;
  let fin = false;
  let error: unknown = null;
  let emitido = false;
  let respuesta: RespuestaEnrutador | null = null;
  const despertar = (): void => {
    const a = avisar;
    avisar = null;
    a?.();
  };
  const senal = peticion.signal;
  const alAbortar = (): void => {
    if (fin) return;
    error = new DOMException("el turno se paró", "AbortError");
    fin = true;
    despertar();
  };
  if (senal?.aborted) alAbortar();
  else senal?.addEventListener("abort", alAbortar, { once: true });
  enrutador({
    ...peticion,
    onChunk: (d) => {
      if (d) {
        cola.push(d);
        despertar();
      }
    },
  })
    .then((r) => {
      respuesta = r;
    })
    .catch((e) => {
      error = e;
    })
    .finally(() => {
      fin = true;
      senal?.removeEventListener("abort", alAbortar);
      despertar();
    });
  for (;;) {
    while (cola.length && !senal?.aborted) {
      emitido = true;
      yield cola.shift()!;
    }
    if (fin || senal?.aborted) break;
    await new Promise<void>((r) => {
      avisar = r;
    });
  }
  if (error) throw error;
  if (senal?.aborted) throw new DOMException("el turno se paró", "AbortError");
  const r = respuesta as RespuestaEnrutador | null;
  alRuta(r?.route);
  // Fuentes sin flujo: el texto llega entero al final.
  if (!emitido && r?.text) yield r.text;
  if (r?.truncado) throw new RespuestaTruncada();
}

/** El planificador por capas. Nunca reintenta un eslabón que ya escribió algo (sus líneas ya corrieron). */
export function crearPlanificador(opciones: OpcionesPlanificador = {}): PlanificadorCapas {
  const reloj = opciones.reloj ?? relojPorDefecto;
  const intentos: IntentoPlan[] = [];
  const enrutador = opciones.enrutador ?? enrutadorAstraura;
  const maxTokens = opciones.maxTokens ?? 600;

  async function* porHttp(r: EspecResuelta, e: EntradaPlan, senal: AbortSignal, clave?: string): AsyncGenerator<string> {
    const d = r.destino;
    if (d.tipo !== "local" && d.tipo !== "directo") return;
    const responses = d.tipo === "directo" && d.protocolo === "responses";
    const f = opciones.fetch ?? fetch;
    const mensajes: ChatMessage[] = [
      { role: "system", content: e.sistema },
      { role: "user", content: e.contexto },
    ];
    let res: Response;
    const plazo = opciones.plazoConexionMs ?? 4000;
    const control = new AbortController();
    const temporizador = setTimeout(() => control.abort(), plazo);
    if (senal.aborted) control.abort();
    else senal.addEventListener("abort", () => control.abort(), { once: true });
    try {
      res = await f(`${d.baseUrl}/${responses ? "responses" : "chat/completions"}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(clave ? { Authorization: `Bearer ${clave}` } : {}) },
        body: JSON.stringify(
          responses
            ? cuerpoResponses(r.modelo, e.sistema, e.contexto, e.imagen, maxTokens)
            : cuerpoOpenAI(r.modelo, mensajes, e.imagen, maxTokens, d.tipo === "local" && d.pensamientoApagado === true),
        ),
        signal: control.signal,
      });
    } catch (err) {
      // `fetch` falla con TypeError o AbortError; un Error llano es el transporte vigilado, que dice por qué no sale.
      const bloqueo = err instanceof Error && err.name === "Error" ? err.message : null;
      throw new FalloAntesDeEscribir("caido", control.signal.aborted ? `sin respuesta en ${plazo} ms` : bloqueo ?? `sin respuesta (${err instanceof Error ? err.name : "Error"})`);
    } finally {
      clearTimeout(temporizador);
    }
    if (res.status === 404) throw new FalloAntesDeEscribir("sin_modelo", `el servidor no tiene «${r.modelo}» (HTTP 404)`);
    if (!res.ok || !res.body) throw new FalloAntesDeEscribir("caido", `HTTP ${res.status}`);
    yield* textoDeSSE(res.body, responses ? eventoResponses : eventoChat);
  }

  async function* turno(e: EntradaPlan, _numero?: number, senalExterna?: AbortSignal): AsyncGenerator<string, void, unknown> {
    intentos.length = 0;
    const t0 = reloj();
    const anotar = (i: IntentoPlan): void => {
      intentos.push(i);
      opciones.registrar?.(i);
      if (i.estado === "ok" && i.primeraLineaMs !== undefined) {
        opciones.medidor?.registrar("planificador", i.primeraLineaMs, `primera línea de ${i.fuenteReal ?? i.spec}`);
      }
    };
    // Parar, Esc dos veces o tu entrada abortan el turno: el fetch local y el enrutador se cortan.
    const senal = senalExterna ?? new AbortController().signal;

    for (const eslabon of opciones.cadena ?? CADENA_PLAN_POR_DEFECTO) {
      if (eslabon.fuente === "externo-pago" && !opciones.permitirPago) {
        anotar({ fuente: eslabon.fuente, spec: "pago", estado: "saltado", ms: 0, motivo: "de pago no permitido" });
        continue;
      }
      const especs = eslabon.especs?.length ? eslabon.especs : [eslabon.fuente === "externo-pago" ? "pago" : "gratis"];
      for (const spec of especs) {
        if (senal.aborted) return;
        const ti = reloj();
        let fuenteReal: string | undefined;
        let flujo: AsyncGenerator<string>;
        try {
          if (spec === "gratis" || spec === "pago") {
            flujo = trozosDelEnrutador(
              enrutador,
              { messages: [{ role: "system", content: e.sistema }, { role: "user", content: e.contexto }], soloGratis: spec === "gratis", soloAgente: true, maxTokens, temperature: 0.2, signal: senal },
              (ruta) => {
                fuenteReal = ruta ? `${ruta.sourceId}:${ruta.model}` : undefined;
                if (ruta?.local) throw falloSinFuente(ruta);
                if (spec === "gratis" && ruta && !ruta.free) throw new FalloAntesDeEscribir("sin_modelo", "el enrutador cedió a una fuente de pago");
              },
            );
          } else {
            const r = resolverEspec(spec, opciones.urls);
            if (r.destino.tipo === "local") flujo = porHttp(r, e, senal);
            else if (r.destino.tipo === "directo") {
              // Externo y de pago: nunca desde un eslabón local, de StarSeed o gratis.
              const permitido = eslabon.fuente === "externo-pago" && opciones.permitirPago;
              const clave = permitido ? await opciones.clave?.(r.vendor) : null;
              if (!clave) {
                if (permitido) anotar({ fuente: eslabon.fuente, spec, estado: "sin_clave", ms: 0, motivo: "sin clave", proveedor: NOMBRE_DIRECTO[r.vendor] ?? r.vendor });
                else anotar({ fuente: eslabon.fuente, spec, estado: "saltado", ms: 0, motivo: "solo en el eslabón de pago permitido" });
                continue;
              }
              flujo = porHttp(r, e, senal, clave);
            }
            else if (r.destino.tipo === "enrutador") {
              const gratis = eslabon.fuente !== "externo-pago" && r.destino.gratis;
              if (!r.destino.gratis && !opciones.permitirPago) {
                anotar({ fuente: eslabon.fuente, spec, estado: "saltado", ms: 0, motivo: "de pago no permitido" });
                continue;
              }
              const fuente = r.destino.fuente;
              flujo = trozosDelEnrutador(
                enrutador,
                {
                  messages: [{ role: "system", content: e.sistema }, { role: "user", content: e.contexto }],
                  soloGratis: gratis,
                  soloAgente: true,
                  maxTokens,
                  temperature: 0.2,
                  signal: senal,
                  ...(fuente ? { forceSource: { sourceId: fuente, modelId: r.modelo } } : {}),
                },
                (ruta) => {
                  fuenteReal = ruta ? `${ruta.sourceId}:${ruta.model}` : undefined;
                  if (ruta?.local) throw falloSinFuente(ruta);
                },
              );
            } else continue;
          }
        } catch (err) {
          anotar({ fuente: eslabon.fuente, spec, estado: "sin_modelo", ms: reloj() - ti, motivo: redactar(err instanceof Error ? err.message : String(err)) });
          continue;
        }

        let primerTrozoMs: number | undefined;
        let primeraLineaMs: number | undefined;
        let escrito = false;
        try {
          for await (const trozo of flujo) {
            if (!escrito) primerTrozoMs = reloj() - t0;
            escrito = true;
            if (primeraLineaMs === undefined && trozo.includes("\n")) primeraLineaMs = reloj() - t0;
            yield trozo;
          }
          if (!escrito) throw new FalloAntesDeEscribir("sin_modelo", "respuesta vacía");
          anotar({ fuente: eslabon.fuente, spec, estado: "ok", ms: reloj() - ti, primerTrozoMs, primeraLineaMs: primeraLineaMs ?? reloj() - t0, fuenteReal });
          return;
        } catch (err) {
          // Un proveedor puede repetir la clave en su error: se tapa antes del registro y de la interfaz.
          const motivo = redactar(err instanceof Error ? err.message : String(err));
          if (senal.aborted) {
            // Parada: ni se sigue ni se prueba otro modelo.
            anotar({ fuente: eslabon.fuente, spec, estado: "abortado", ms: reloj() - ti, primerTrozoMs, primeraLineaMs, motivo: "el turno se paró", fuenteReal });
            return;
          }
          if (err instanceof RespuestaTruncada) {
            // Límite de tokens del modelo: la sesión descarta la línea a medias y se lo dice al modelo.
            anotar({ fuente: eslabon.fuente, spec, estado: "truncado", ms: reloj() - ti, primerTrozoMs, primeraLineaMs, motivo, fuenteReal });
            throw err;
          }
          if (escrito) {
            // Sus líneas ya corrieron: no se repite el turno en otro modelo. El fallo sube a la sesión,
            // que descarta la línea a medias del búfer (nunca la ejecuta), como Freefall.
            anotar({ fuente: eslabon.fuente, spec, estado: "cortado", ms: reloj() - ti, primerTrozoMs, primeraLineaMs, motivo, fuenteReal });
            throw new Error(motivo);
          }
          const proveedor = err instanceof FaltaClave ? err.proveedor : proveedorSinClave(motivo);
          if (proveedor) anotar({ fuente: eslabon.fuente, spec, estado: "sin_clave", ms: reloj() - ti, motivo, proveedor });
          else anotar({ fuente: eslabon.fuente, spec, estado: err instanceof FalloAntesDeEscribir ? err.estado : "caido", ms: reloj() - ti, motivo, fuenteReal });
        }
      }
    }
    // Nadie escribió. Si lo último que quedaba por probar era un proveedor sin clave, esa es la causa.
    const ultimo = intentos.filter((i) => i.estado !== "saltado").pop();
    if (ultimo?.proveedor) throw new FaltaClave(ultimo.proveedor);
  }

  return {
    intentos,
    turno,
    async *generar(peticion: string) {
      const e = opciones.entrada ? opciones.entrada(peticion) : { sistema: promptSistema(), contexto: `Task: ${peticion}` };
      yield* turno(e);
    },
  };
}

/** Las órdenes del plan, ya interpretadas por `ParserLineas` según llegan, con la primera línea medida. */
export async function* lineasDelPlan(
  trozos: AsyncIterable<string>,
  opcionesParser: OpcionesParser = {},
  medida?: { reloj?: () => number; medidor?: MedidorCapas; detalle?: string },
): AsyncGenerator<Parseado, void, unknown> {
  const reloj = medida?.reloj ?? relojPorDefecto;
  const t0 = reloj();
  const parser = new ParserLineas(opcionesParser);
  let medida1 = false;
  const salir = function* (ps: Parseado[]): Generator<Parseado> {
    for (const p of ps) {
      if (!medida1) {
        medida1 = true;
        medida?.medidor?.registrar("planificador", reloj() - t0, medida.detalle ?? "primera orden");
      }
      yield p;
    }
  };
  for await (const t of trozos) yield* salir(parser.alimentar(t));
  yield* salir(parser.cerrar());
}
