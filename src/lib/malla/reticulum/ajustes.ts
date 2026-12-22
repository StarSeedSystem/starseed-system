/**
 * malla/reticulum/ajustes — ajustes de la red Reticulum, apagada de fábrica (DSM1222B).
 * ═════════════════════════════════════════════════════════════════════════════════════════════
 * Módulo puro con almacén inyectable: { encendida: boolean; nodos: string[] }.
 * Por defecto apagada y sin nodos. normalizarAjustesReticulum acepta solo wss://
 * (y ws:// si el destino es local o privado: 127.0.0.1, 10/8, 172.16/12, 192.168/16, *.local),
 * sin duplicados y 8 nodos como máximo. Un valor desconocido vuelve al de fábrica; nunca lanza.
 */

export interface AjustesReticulum {
  readonly encendida: boolean;
  readonly nodos: readonly string[];
}

export const AJUSTES_FABRICA: AjustesReticulum = { encendida: false, nodos: [] };

const ES_WSS = /^wss:\/\/[^\s]+$/i;
const ES_WS = /^ws:\/\/[^\s]+$/i;

function extraerHost(url: string): string | null {
  try {
    const u = new URL(url);
    return u.hostname.toLowerCase();
  } catch {
    return null;
  }
}

function esIpPrivada(host: string): boolean {
  if (host === "127.0.0.1" || host === "localhost") return true;
  if (host.endsWith(".local")) return true;

  const ip = host.split(":")[0];
  const partes = ip.split(".").map((p) => parseInt(p, 10));
  if (partes.length !== 4 || partes.some((p) => Number.isNaN(p))) return false;

  const [a, b] = partes;
  if (a === 10) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  return false;
}

function esUrlValida(nodo: string): boolean {
  if (ES_WSS.test(nodo)) return true;
  if (!ES_WS.test(nodo)) return false;
  const host = extraerHost(nodo);
  return host !== null && esIpPrivada(host);
}

function normalizarHostParaDedup(nodo: string): string {
  const host = extraerHost(nodo);
  if (!host) return nodo.toLowerCase();
  let protocolo = "wss:";
  let puerto = "";
  if (nodo.startsWith("ws://")) {
    protocolo = "ws:";
    const resto = nodo.slice(5);
    const idx = resto.indexOf(":");
    if (idx >= 0) {
      const despues = resto.slice(idx + 1);
      const fin = despues.indexOf("/");
      puerto = fin >= 0 ? despues.slice(0, fin) : despues;
    }
  } else if (nodo.startsWith("wss://")) {
    const resto = nodo.slice(6);
    const idx = resto.indexOf(":");
    if (idx >= 0) {
      const despues = resto.slice(idx + 1);
      const fin = despues.indexOf("/");
      puerto = fin >= 0 ? despues.slice(0, fin) : despues;
    }
  }
  return `${protocolo}//${host}${puerto ? `:${puerto}` : ""}`;
}

export function normalizarAjustesReticulum(entrada: unknown): AjustesReticulum {
  if (!entrada || typeof entrada !== "object") return AJUSTES_FABRICA;

  const obj = entrada as Record<string, unknown>;
  if (typeof obj.encendida !== "boolean") return AJUSTES_FABRICA;
  if (!Array.isArray(obj.nodos)) return AJUSTES_FABRICA;

  const vistos = new Set<string>();
  const validos: string[] = [];

  for (const nodo of obj.nodos) {
    if (typeof nodo !== "string") continue;
    if (!esUrlValida(nodo)) continue;

    const clave = normalizarHostParaDedup(nodo);
    if (vistos.has(clave)) continue;
    vistos.add(clave);
    validos.push(nodo);
    if (validos.length >= 8) break;
  }

  return { encendida: obj.encendida, nodos: validos };
}

export const CLAVE_AJUSTES_RETICULUM = "starseed.malla.reticulum.ajustes.v1";

export function leerAjustesReticulum(): AjustesReticulum {
  if (typeof window === "undefined") return AJUSTES_FABRICA;
  try {
    const raw = window.localStorage.getItem(CLAVE_AJUSTES_RETICULUM);
    return raw ? normalizarAjustesReticulum(JSON.parse(raw)) : AJUSTES_FABRICA;
  } catch {
    return AJUSTES_FABRICA;
  }
}

export function guardarAjustesReticulum(ajustes: AjustesReticulum): AjustesReticulum {
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(CLAVE_AJUSTES_RETICULUM, JSON.stringify(ajustes));
    } catch {
      /* almacenamiento lleno */
    }
  }
  return ajustes;
}
