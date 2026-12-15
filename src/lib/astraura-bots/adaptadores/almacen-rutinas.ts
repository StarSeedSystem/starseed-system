"use client";
/**
 * Almacén de rutinas programadas de bots (BKL1214 · astraura-bots-fuentes-extra.md P5).
 * Cada rutina pertenece a un bot (rutina.bot.id). Se guarda en localStorage de
 * ESTE aparato y, con sesión, se espeja best-effort a la cuenta con mergeUserPrefs
 * (el espejo nunca lanza ni bloquea el guardado local).
 */
import type { Rutina } from "../rutinas-bot";
import { mergeUserPrefs } from "@/lib/sync/user-prefs";

export const CLAVE_RUTINAS = "starseed.astraura.bots.rutinas.v1";
export const EVENTO_RUTINAS = "starseed:astraura-bots-rutinas";

interface Envoltorio {
  version: number;
  porBot: Record<string, Rutina[]>;
}

const vacio = (): Envoltorio => ({ version: 1, porBot: {} });

function leer(): Envoltorio {
  if (typeof window === "undefined") return vacio();
  try {
    const bruto = window.localStorage.getItem(CLAVE_RUTINAS);
    const crudo: unknown = bruto === null ? null : JSON.parse(bruto);
    if (!crudo || typeof crudo !== "object") return vacio();
    const crudoPorBot = (crudo as { porBot?: unknown }).porBot;
    const porBot: Record<string, Rutina[]> = {};
    if (crudoPorBot && typeof crudoPorBot === "object" && !Array.isArray(crudoPorBot)) {
      for (const [botId, lista] of Object.entries(crudoPorBot as Record<string, unknown>)) {
        if (!Array.isArray(lista)) continue;
        porBot[botId] = lista.filter((x): x is Rutina => {
          if (!x || typeof x !== "object") return false;
          const r = x as Record<string, unknown>;
          const bot = r.bot as Record<string, unknown> | null;
          const dueno = bot && typeof bot.dueno === "object" ? bot.dueno as Record<string, unknown> : null;
          return typeof r.id === "string" && bot !== null &&
            typeof bot.id === "string" &&
            dueno !== null &&
            typeof dueno.cuentaId === "string" &&
            typeof r.cadaMs === "number" && typeof r.ultimaEjecucion === "number" &&
            typeof r.fallosSeguidos === "number" && typeof r.pausada === "boolean" &&
            typeof r.avisoEmitido === "boolean";
        });
      }
    }
    return { version: 1, porBot };
  } catch {
    return vacio();
  }
}

/** Rutinas de un bot, en el orden en que se guardaron. */
export function listar(botId: string): Rutina[] {
  return leer().porBot[botId] ?? [];
}

/** Rutinas de todas las cuentas del perfil actual. */
export function listarTodas(): Rutina[] {
  const env = leer();
  return Object.values(env.porBot).flat();
}

/** Alta o actualización por `rutina.id` dentro del bot que la dirige. */
export function guardar(rutina: Rutina): void {
  if (typeof window === "undefined") return;
  const actual = leer();
  const botId = rutina.bot.id;
  const previas = actual.porBot[botId] ?? [];
  const lista = previas.some((r) => r.id === rutina.id)
    ? previas.map((r) => (r.id === rutina.id ? rutina : r))
    : [...previas, rutina];
  const envoltorio: Envoltorio = { version: 1, porBot: { ...actual.porBot, [botId]: lista } };
  try {
    window.localStorage.setItem(CLAVE_RUTINAS, JSON.stringify(envoltorio));
  } catch {
    return;
  }
  try {
    window.dispatchEvent(new CustomEvent(EVENTO_RUTINAS));
  } catch {
    /* sin observadores no pasa nada */
  }
  void mergeUserPrefs({ [CLAVE_RUTINAS]: envoltorio }).catch(() => undefined);
}

/** Elimina una rutina por id del bot. */
export function borrar(botId: string, rutinaId: string): void {
  if (typeof window === "undefined") return;
  const actual = leer();
  const previas = actual.porBot[botId] ?? [];
  const lista = previas.filter((r) => r.id !== rutinaId);
  if (lista.length === previas.length) return;
  const envoltorio: Envoltorio = { version: 1, porBot: { ...actual.porBot, [botId]: lista } };
  try {
    window.localStorage.setItem(CLAVE_RUTINAS, JSON.stringify(envoltorio));
  } catch {
    return;
  }
  try {
    window.dispatchEvent(new CustomEvent(EVENTO_RUTINAS));
  } catch {
    /* sin observadores no pasa nada */
  }
  void mergeUserPrefs({ [CLAVE_RUTINAS]: envoltorio }).catch(() => undefined);
}

/** Cambios del almacén en esta pestaña. Devuelve la desuscripción. */
export function suscribirRutinas(cb: () => void): () => void {
  if (typeof window === "undefined") return () => undefined;
  window.addEventListener(EVENTO_RUTINAS, cb);
  return () => window.removeEventListener(EVENTO_RUTINAS, cb);
}
