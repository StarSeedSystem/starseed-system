/**
 * transporte-malla — adaptador de transporte sobre la malla (ENJ1214A)
 * ═════════════════════════════════════════════════════════════════════════════════════════
 * Convierte un PuertoMalla (inyectado) en un TransporteEnj inyectado.
 * El transporte no tiene dependencias propias de lib/malla/transporte-universal.ts.
 */

import { escribirMensajeEnj } from "./protocolo";
import type { SesionEnjambre, ViaInfo } from "./enjambre";
import type { MensajeEnj } from "./protocolo";

export interface PuertoMalla {
  enviarTexto(par: string, via: string | null, texto: string): boolean;
  alTexto(cb: (par: string, via: string | null, texto: string) => void): () => void;
}

export interface TransporteEnj {
  enviar(par: string, via: string | null, msg: Record<string, unknown>): void;
}

export function viasDeEnlaces(
  enlaces: readonly { id: string; tipo: string; mbps?: number; costo?: boolean }[]
): ViaInfo[] {
  return enlaces.map((e) => ({
    id: e.id,
    lana: undefined,
    capacidadKbps: e.mbps !== undefined ? e.mbps * 1000 : null,
    latenciaMs: null,
    costo: e.costo !== undefined ? (e.costo ? 1 : 0) : undefined,
    fiabilidad: undefined,
  }));
}

export function crearTransporteEnj(puerto: PuertoMalla): TransporteEnj {
  return {
    enviar(par, via, msg) {
      const texto = escribirMensajeEnj(msg as unknown as MensajeEnj);
      if (!texto || typeof texto !== "object") return;
      const textoStr = JSON.stringify(texto);
      if (textoStr.length > 256 * 1024) {
        return;
      }
      try {
        const ok = puerto.enviarTexto(par, via, textoStr);
        if (!ok) {
          return;
        }
      } catch {
        return;
      }
    },
  };
}

export function conectarSesion(
  sesion: Pick<SesionEnjambre, "alMensaje">,
  puerto: PuertoMalla
): () => void {
  let cancelar: (() => void) | undefined;

  cancelar = puerto.alTexto((par, via, texto) => {
    if (typeof texto !== "string") return;
    if (!texto.startsWith("{")) return;
    if (texto.length > 300 * 1024) return;
    try {
      const objeto = JSON.parse(texto);
      sesion.alMensaje(par, via ?? "", objeto);
    } catch {
      /* errores del motor no escapan */
    }
  });

  return () => {
    if (cancelar) cancelar();
  };
}