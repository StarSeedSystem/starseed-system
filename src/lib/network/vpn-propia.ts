"use client";

/**
 * VPN1223B · La VPN propia de StarSeed OS, vista desde la página. El túnel, las reglas y las claves viven en el servidor
 * local de la app (`native/servidor-local/vpn.cjs`): aquí solo se manda una orden y se recibe el estado, sin claves.
 * Contrato: `architecture/vpn-y-malla-1223.md`.
 */

import { useSyncExternalStore } from "react";
import { postLocalPorDefecto, type PostLocal } from "@/lib/malla/puerta/puente-local";

export type Via = "vpn" | "directo" | "malla" | "bloquear";
export interface ReglaVpn { patron: string; via: Via; perfil: string | null }
export interface HorarioVpn { desde: string; hasta: string; dias: number[] }

export interface AjustesVpn {
  modo: "manual" | "auto";
  navegador: "todo" | "lista" | "nada";
  prestado: "directo" | "vpn";
  starseed: "directo" | "vpn";
  corte: boolean;
  sinInternet: "malla" | "cortar";
  eleccion: "orden" | "rapida" | "rotar" | "fija";
  perfilFijo: string | null;
  rotarHoras: number;
  reposoMin: number;
  dns: string[];
  reglas: ReglaVpn[];
  auto: {
    redesNuevas: boolean;
    conocidas: Array<{ huella: string; nombre: string }>;
    limitada: "igual" | "encender" | "apagar";
    horario: HorarioVpn | null;
    otraVpn: "apagar" | "igual";
  };
}
/** Lo que se manda para cambiar: solo lo que cambia. */
export type CambioAjustes = Partial<Omit<AjustesVpn, "auto">> & { auto?: Partial<AjustesVpn["auto"]> };

export interface PerfilVpn {
  id: string;
  nombre: string;
  origen: "archivo" | "nodo";
  activo: boolean;
  saltoPor: string | null;
  servidor: string;
  publica: string;
  direcciones: string[];
  dns: string[];
  todoInternet: boolean;
  permitidas: string[];
  estado: "conectado" | "conectando" | "sin-respuesta" | "apagado";
  latenciaMs: number | null;
  subidos: number;
  bajados: number;
}

export interface EstadoVpnPropia {
  disponible: boolean;
  encendida: boolean;
  motivo: string;
  pausaHasta: number | null;
  activo: string | null;
  averia: string | null;
  ajustes: AjustesVpn;
  perfiles: PerfilVpn[];
  red: { huella: string | null; limitada: boolean | null; otraVpn: boolean | null };
  sucesos: Array<{ en: number; texto: string }>;
  recientes: Array<{ en: number; host: string; via: Via; motivo: string }>;
  /** Puerto del proxy local por el que la app lleva el navegador; `null` = ahora no hace falta. */
  proxy: number | null;
  nombreActivo: string | null;
}
type Vista = { ip: string; pais: string | null } | null;
export interface RespuestaVpn extends EstadoVpnPropia {
  error?: string;
  nuevos?: string[];
  ignorados?: string[];
  guion?: string;
  prueba?: { ok: boolean; latenciaMs?: number; vpn?: Vista; directa?: Vista; distinta?: boolean | null };
}

const CADA_MS = 5_000;
const CADA_SIN_PERFILES_MS = 60_000;
/** Sin lado de Node (web, o app anterior) la respuesta no va a cambiar. */
const CADA_SIN_NODE_MS = 15 * 60_000;

export interface VpnPropia {
  /** `undefined` = aún no se sabe; `null` = este StarSeed OS no la trae (web, o app anterior). */
  estado(): EstadoVpnPropia | null | undefined;
  suscribir(cb: () => void): () => void;
  /** Manda una orden. Lanza un Error con el motivo, ya escrito para la persona. */
  orden(orden: string, datos?: Record<string, unknown>): Promise<RespuestaVpn>;
}

export function crearVpnPropia(post: PostLocal): VpnPropia {
  let estado: EstadoVpnPropia | null | undefined;
  let reloj: ReturnType<typeof setTimeout> | null = null;
  let turno = 0;
  const oyentes = new Set<() => void>();

  const publicar = (e: EstadoVpnPropia | null) => {
    if (JSON.stringify(e) === JSON.stringify(estado)) return;
    estado = e;
    for (const cb of [...oyentes]) cb();
  };
  const pedir = async (orden: string, datos: Record<string, unknown> = {}): Promise<RespuestaVpn | null> => {
    const r = await post("tunel", JSON.stringify({ ...datos, orden }), { "content-type": "application/json" });
    if (!r.ok) return null;
    const j = (await r.json()) as RespuestaVpn;
    return j && j.disponible ? j : null;
  };
  /** Lo de una sola vez (guion con claves, prueba, error) no se queda en el estado compartido. */
  const soloEstado = ({ error: _e, nuevos: _n, ignorados: _i, guion: _g, prueba: _p, ...e }: RespuestaVpn): EstadoVpnPropia => e;

  const mirar = async () => {
    const mio = ++turno;
    // Un tropiezo suelto no borra lo que se sabía; que no exista la orden (web, app anterior), sí.
    const r = await pedir("estado").catch(() => undefined);
    if (mio === turno && (r !== undefined || estado === undefined)) publicar(r ? soloEstado(r) : null); // una orden de mientras tanto manda más
    programar();
  };
  const programar = () => {
    if (reloj) clearTimeout(reloj);
    reloj = oyentes.size ? setTimeout(() => void mirar(), !estado ? CADA_SIN_NODE_MS : estado.perfiles.length ? CADA_MS : CADA_SIN_PERFILES_MS) : null;
  };

  return {
    estado: () => estado,
    suscribir(cb) {
      oyentes.add(cb);
      if (oyentes.size === 1) void mirar();
      return () => {
        oyentes.delete(cb);
        if (!oyentes.size) programar();
      };
    },
    async orden(orden, datos) {
      turno++;
      const r = await pedir(orden, datos).catch(() => null);
      turno++;
      if (!r) throw new Error("La app no contesta. Vuelve a intentarlo.");
      publicar(soloEstado(r));
      programar();
      if (r.error) throw new Error(r.error);
      return r;
    },
  };
}

export const vpnPropia = crearVpnPropia((...a) => postLocalPorDefecto()(...a));

export const useVpnPropia = (vpn: VpnPropia = vpnPropia): EstadoVpnPropia | null | undefined =>
  useSyncExternalStore(vpn.suscribir, vpn.estado, () => undefined);

/** Si es la VPN la que no deja ver `url`, la frase para la persona; `null` = la VPN no tiene que ver. */
export function avisoDeVpn(e: EstadoVpnPropia | null | undefined, url: string): string | null {
  if (!e?.encendida) return null;
  let host: string;
  try { host = new URL(url).hostname; } catch { return null; }
  // Lo último que el proxy decidió para ese sitio (las reglas pueden llevarlo directo o bloquearlo). Solo recuerda los
  // últimos 30: si ya no está, vale lo general.
  const via = e.recientes.find((r) => r.host === host)?.via ?? (e.ajustes.navegador === "todo" ? "vpn" : null);
  if (via === "bloquear") return "Tienes una regla de la VPN que bloquea este sitio. Se cambia en Señales › VPN.";
  const conectada = e.perfiles.some((p) => p.estado === "conectado");
  if (via === "vpn" && e.ajustes.corte && !conectada) return "Tu VPN no contesta y tienes puesto cortar si cae. Se cambia en Señales › VPN.";
  return null;
}
