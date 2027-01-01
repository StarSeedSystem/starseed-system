"use client";

/**
 * internet-gratuito/avisos-antenas — mide las antenas de este nodo, avisa en el centro de notificaciones y, si la persona
 * lo eligió, publica la sugerencia en sus chats de grupo o de página (INT1222-I). Las reglas viven en `sugerencias-antenas.ts`.
 */
import { postLocalPorDefecto } from "@/lib/malla/puerta/puente-local";
import { CLAVE_SUGERENCIAS, encargoAstraura, porAvisar, sanearAjustesSugerencias, sanearAntenas, sanearCortes, sugerirAntenas, type AjustesSugerencias, type AntenasNodo, type CortesRouter, type NodoConAntenas, type SugerenciaAntenas } from "./sugerencias-antenas";

const PRIMERA_MS = 2 * 60_000;
const CADA_MS = 6 * 60 * 60_000;
const CLAVE_CORTES = "starseed.cortes-router.v1";

/** `null` en el navegador y en apps sin esta lectura. */
export async function leerAntenasDeEsteNodo(post = postLocalPorDefecto()): Promise<AntenasNodo | null> {
  try {
    const r = await post("antenas", "{}");
    return r.ok ? sanearAntenas(await r.json()) : null;
  } catch {
    return null;
  }
}

/** Este nodo recién medido y las demás neuronas de la cuenta, con lo último que publicaron. */
export async function nodosDeLaCuenta(): Promise<NodoConAntenas[]> {
  const { listNeurons, thisDeviceId } = await import("@/lib/neurons/neurons");
  const [aqui, lista] = await Promise.all([leerAntenasDeEsteNodo(), listNeurons().catch(() => [])]);
  const yo = thisDeviceId();
  const otros = lista.filter((n) => n.id !== yo).flatMap((n) => {
    const a = sanearAntenas(n.capabilities?.antenas);
    return a ? [{ ...a, id: n.id, nombre: n.name }] : [];
  });
  return aqui ? [{ ...aqui, id: yo, nombre: lista.find((n) => n.id === yo)?.name ?? "Este aparato", esEste: true, cortes: leerCortes() }, ...otros] : otros;
}

export function leerAjustesSugerencias(): AjustesSugerencias {
  try {
    return sanearAjustesSugerencias(JSON.parse(window.localStorage.getItem(CLAVE_SUGERENCIAS) ?? "null"));
  } catch {
    return sanearAjustesSugerencias(null);
  }
}

/** `false` si no se pudo guardar: entonces no se avisa, para no repetir el mismo aviso en cada arranque. */
export function guardarAjustesSugerencias(a: AjustesSugerencias): boolean {
  try {
    window.localStorage.setItem(CLAVE_SUGERENCIAS, JSON.stringify(a));
    return true;
  } catch {
    return false;
  }
}

/** En un chat se publica sin el nombre del nodo ni la orden: los demás solo necesitan la idea. */
export function textoParaChat(s: SugerenciaAntenas): string {
  return `Sugerencia de red de Astraura: ${s.titulo.replace(s.nodo, "un nodo")}. ${s.texto}`;
}

export async function revisarAntenas(nodos: () => Promise<NodoConAntenas[]> = nodosDeLaCuenta): Promise<SugerenciaAntenas[]> {
  const antes = leerAjustesSugerencias();
  if (!antes.avisar) return [];
  const medidos = await nodos();
  if (!medidos.some((n) => n.esEste)) return [];
  const { avisos, ajustes } = porAvisar(antes, sugerirAntenas(medidos), Date.now());
  if (!guardarAjustesSugerencias(ajustes) || !avisos.length) return [];
  const { notifyFromApp } = await import("@/lib/notifications/app-notify");
  for (const s of avisos) {
    notifyFromApp({ appId: "senales", title: s.titulo, body: s.texto, icon: "RadioTower", level: "info", actions: [{ label: "Ver cómo", href: "/red-mesh#sugerencias-antenas" }], dedupeKey: `antenas:${s.id}`, popup: false });
  }
  if (ajustes.chats.length) {
    const { sendMessage } = await import("@/lib/messages/dm");
    for (const chat of ajustes.chats) for (const s of avisos) await sendMessage(chat, { body: textoParaChat(s), kind: "agent" });
  }
  return avisos;
}

function leerCortes(): CortesRouter | null {
  try {
    return sanearCortes(JSON.parse(window.localStorage.getItem(CLAVE_CORTES) ?? "null"), Date.now());
  } catch {
    return null;
  }
}

/** INT1222-AD · Tras un corte: si viene del router, se guarda y se avisa ya (la revisión normal tarda horas). */
export async function revisarCorte(post = postLocalPorDefecto()): Promise<SugerenciaAntenas[]> {
  const r = await post("cambios-wifi", "{}");
  const visto = r.ok ? sanearCortes({ ...(await r.json()), visto: Date.now() }, Date.now()) : null;
  if (!visto) return [];
  window.localStorage.setItem(CLAVE_CORTES, JSON.stringify(visto));
  return revisarAntenas();
}

/** Con los modelos que la persona tenga puestos en Astraura, locales o de fuera, en su orden de siempre. */
export async function preguntarAstraura(nodos: readonly NodoConAntenas[], pregunta: string, signal?: AbortSignal): Promise<{ texto: string; modelo?: string }> {
  const { astrauraChat } = await import("@/ai/astraura/router");
  const r = await astrauraChat({ messages: encargoAstraura(nodos, pregunta), temperature: 0.2, maxTokens: 600, soloAgente: true, ...(signal ? { signal } : {}) });
  const texto = String(r?.text ?? "").trim();
  if (!texto) throw new Error("Astraura no devolvió respuesta.");
  return { texto, ...(r.route?.modelLabel ? { modelo: r.route.modelLabel } : {}) };
}

export function iniciarAvisosAntenas(): () => void {
  let turno: ReturnType<typeof setTimeout>;
  const vuelta = () => {
    void revisarAntenas().catch(() => { /* se reintenta en la próxima vuelta */ });
    turno = setTimeout(vuelta, CADA_MS);
  };
  turno = setTimeout(vuelta, PRIMERA_MS);
  return () => clearTimeout(turno);
}
