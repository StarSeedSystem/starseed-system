/**
 * tarjeta-reticulum-helpers — funciones puras para la tarjeta Red Reticulum (DSM1222E).
 * Sin efectos secundarios, solo entrada → salida.
 */

import { deHex } from "@/lib/malla/conectores/motor-reticulum";

export const MAX_NODOS = 8;
const PREFIJO_QR = "starseed-rns:1:";

export interface EstadoMedioReticulum {
  readonly url: string;
  readonly conectado: boolean;
  readonly fallos: number;
  readonly apagadoPor?: string;
}

const FALLOS_PARA_APAGAR = 3;

export function formatearEstadoNodo(nodo: EstadoMedioReticulum): string {
  if (nodo.conectado) return "Conectado";
  if (nodo.apagadoPor) return `Apagado: ${nodo.apagadoPor}`;
  if (nodo.fallos >= FALLOS_PARA_APAGAR) return "Apagado: motivo desconocido";
  if (nodo.fallos > 0) return "Intentando…";
  return "Desconectado";
}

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

export function validarUrlNodo(nodo: string): boolean {
  if (ES_WSS.test(nodo)) return true;
  if (!ES_WS.test(nodo)) return false;
  const host = extraerHost(nodo);
  return host !== null && esIpPrivada(host);
}

export function generarTextoQr(direccion: string): string | null {
  return deHex(direccion) ? PREFIJO_QR + direccion.toLowerCase() : null;
}

export function formatearTiempoEspera(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return `${s} s`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min`;
  return `${Math.round(m / 60)} h`;
}