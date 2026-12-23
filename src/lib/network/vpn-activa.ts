"use client";

/**
 * VPN1223A · ¿Hay una VPN encendida en este aparato? Lo mide el servidor local de la app (`puerta.cjs`, acción `vpn`); una
 * web no puede saberlo. Sirve para avisar de lo que una VPN cambia en la malla: puede esconder las neuronas de la misma red
 * y hace que la IP pública no diga dónde está el aparato. Contrato: `architecture/vpn-y-malla-1223.md`.
 */

import { useEffect, useState } from "react";
import { leerVpnActiva, postLocalPorDefecto, type LecturaVpn, type PostLocal } from "@/lib/malla/puerta/puente-local";

export type EstadoVpn = "activa" | "privada" | "no" | "no-se-sabe";

export function estadoVpn(l: LecturaVpn | null): EstadoVpn {
  if (l?.salida) return "activa";
  if (l?.privada) return "privada";
  return l?.salida === false ? "no" : "no-se-sabe";
}

const CADA_MS = 60_000;
/** Sin lado de Node (web, o app anterior) la respuesta no va a cambiar: casi no se vuelve a preguntar. */
const CADA_SIN_NODE_MS = 15 * 60_000;

/** Lectura compartida por todo lo que la pide a la vez, para no preguntar al sistema una vez por panel. */
export function crearLectorVpn(post: PostLocal, ahora: () => number = Date.now): () => Promise<LecturaVpn | null> {
  let caduca = -Infinity;
  let ultima: Promise<LecturaVpn | null> = Promise.resolve(null);
  return () => {
    if (ahora() >= caduca) {
      caduca = ahora() + CADA_MS;
      ultima = leerVpnActiva(post).then((l) => {
        if (!l) caduca = ahora() + CADA_SIN_NODE_MS;
        return l;
      });
    }
    return ultima;
  };
}

export const leerVpn = crearLectorVpn((...a) => postLocalPorDefecto()(...a));

/** Estado de la VPN de este aparato, al día mientras el panel está a la vista. */
export function useVpnActiva(): EstadoVpn {
  const [estado, setEstado] = useState<EstadoVpn>("no-se-sabe");
  useEffect(() => {
    let vivo = true;
    const mirar = () => {
      if (document.hidden) return;
      void leerVpn().then((l) => vivo && setEstado(estadoVpn(l)));
    };
    mirar();
    const t = setInterval(mirar, CADA_MS);
    document.addEventListener("visibilitychange", mirar);
    return () => {
      vivo = false;
      clearInterval(t);
      document.removeEventListener("visibilitychange", mirar);
    };
  }, []);
  return estado;
}
