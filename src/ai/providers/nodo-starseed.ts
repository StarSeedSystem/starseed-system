"use client";

/**
 * nodo-starseed — la IA de tu nodo StarSeed, pagada con Semillas (NOD1224 · architecture/nodos-starseed-1224.md §3).
 * Gasta: nunca se elige sola. La persona la añade en «Proveedores de IA». Se carga a demanda para no pesar en el arranque.
 */
import type { ChatMessage, ChatOptions, ChatResponse, DecryptedProviderConfig, Provider, ProviderInfo } from "./types";

const MODELO = "starseed/ligero";

const info: ProviderInfo = {
  id: "nodo-starseed",
  label: "Nodo StarSeed (Semillas)",
  description: "El modelo de tu nodo StarSeed autorizado. Gasta Semillas. El nodo de prueba no tiene GPU: puede tardar minutos.",
  requiresKey: false,
  local: false,
  defaultBaseUrl: "nodo://starseed",
  defaultModels: [MODELO],
};

async function nodoVivo() {
  const [{ refrescarCuenta, nodoAutorizado }, api] = await Promise.all([import("@/lib/servidores-starseed/cuenta"), import("@/lib/servidores-starseed/nodo")]);
  const nodo = nodoAutorizado(await refrescarCuenta());
  if (!nodo) throw new Error("Tu cuenta no tiene un nodo StarSeed autorizado.");
  return { nodo, api };
}

async function chat(_config: DecryptedProviderConfig, messages: ChatMessage[], options: ChatOptions): Promise<ChatResponse> {
  const { nodo, api } = await nodoVivo();
  const r = await api.preguntar(nodo, options.model || MODELO, messages.map(({ role, content }) => ({ role, content })), Math.min(2048, Math.max(1, Math.round(options.maxTokens ?? 512))), options.signal);
  if (r.texto) options.onChunk?.(r.texto);
  return { text: r.texto, raw: { via: "nodo-starseed", nodo: nodo.id, gasto: r.gasto } };
}

const listModels = async (): Promise<string[]> => nodoVivo().then(async ({ nodo, api }) => (await api.fichaDe(nodo)).ia, () => [MODELO]);

export const nodoStarseedProvider: Provider = { info, chat, listModels };
