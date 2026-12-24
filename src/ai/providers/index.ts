/**
 * Provider registry. Centralized lookup so call sites stay provider-agnostic.
 */

import type { Provider, ProviderId } from "./types";
import { starseedProvider } from "./starseed";
import { ollamaProvider } from "./ollama";
import { openaiProvider } from "./openai";
import { anthropicProvider } from "./anthropic";
import { googleProvider } from "./google";
import { deepseekProvider } from "./deepseek";
import { groqProvider } from "./groq";
import { abliterationProvider } from "./abliteration";
import { openrouterProvider } from "./openrouter";
import { nvidiaProvider } from "./nvidia";
import { astraura158Provider } from "./astraura-158";
import { astraura158MallaProvider } from "./astraura-158-malla";
import { nodoStarseedProvider } from "./nodo-starseed";
import { iaMallaProvider } from "./ia-malla";

export const PROVIDERS: Record<ProviderId, Provider> = {
  // Astraura 1.58-bit (Adenda 153): backend soberano propio, PRIMARIO por defecto.
  "astraura-158": astraura158Provider,
  // Astraura 1.58 por la malla P2P (Ola 367): otra neurona de la cuenta la
  // sirve por el canal WebRTC — ver `src/lib/network/astraura-por-malla.ts`.
  "astraura-158-malla": astraura158MallaProvider,
  // IA de CUALQUIER modelo por la malla P2P (Ola 368): otra neurona ejecuta el
  // turno con SU PROPIO enrutador — ver `src/lib/network/ia-por-malla.ts`.
  "ia-malla": iaMallaProvider,
  starseed: starseedProvider,
  ollama: ollamaProvider,
  openai: openaiProvider,
  // OpenAI-compatible reuses the OpenAI adapter with a different base URL.
  "openai-compatible": openaiProvider,
  anthropic: anthropicProvider,
  google: googleProvider,
  deepseek: deepseekProvider,
  groq: groqProvider,
  abliteration: abliterationProvider,
  // OpenRouter tiene adaptador PROPIO desde la Adenda 67 (P0-2): envía las
  // cabeceras `HTTP-Referer`/`X-Title` que OpenRouter espera de una app web,
  // ignora los keep-alive SSE (": OPENROUTER PROCESSING") y prioriza `:free`.
  // Antes era un `openaiProvider` con otra `info` → sin cabeceras, y con ids de
  // modelo por defecto obsoletos (`google/gemini-pro` ya no existe).
  openrouter: openrouterProvider,
  // NVIDIA NIM (Adenda 219): 80+ modelos abiertos en GPUs de NVIDIA; acceso
  // comunitario por /api/ai/nvidia (clave compartida solo en el servidor).
  nvidia: nvidiaProvider,
  // Nodo StarSeed (NOD1224): gasta Semillas, así que nunca se elige solo.
  "nodo-starseed": nodoStarseedProvider,
};

/** Ordered for the picker UI: privacy-first first. */
export const PROVIDER_ORDER: ProviderId[] = [
  "astraura-158",
  "astraura-158-malla",
  "ia-malla",
  "starseed",
  "ollama",
  "deepseek",
  "groq",
  "openrouter",
  "nvidia",
  "openai",
  "anthropic",
  "google",
  "openai-compatible",
  // Gasta Semillas: solo si la persona lo añade.
  "nodo-starseed",
  // abliteration es de PAGO (saldo en USD): va al final y nunca se
  // autoselecciona; el resto del orden no cambia.
  "abliteration",
];

export function getProvider(id: ProviderId): Provider {
  const p = PROVIDERS[id];
  if (!p) throw new Error(`Unknown provider: ${id}`);
  return p;
}

export * from "./types";
