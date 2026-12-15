import type { SesionEnjambre, TransporteEnj, ViaInfo } from "./enjambre";
import { escribirMensajeEnj, leerMensajeEnj } from "./protocolo";

export interface PuertoMalla {
  enviarTexto(par: string, via: string | null, texto: string): boolean;
  alTexto(cb: (par: string, via: string | null, texto: string) => void): () => void;
}

const LIMITE_ENVIO = 256 * 1024;
const LIMITE_ENTRADA = 300 * 1024;

function tamanoTexto(texto: string): number {
  return new TextEncoder().encode(texto).byteLength;
}

function serializarMensaje(msg: Record<string, unknown>): string | null {
  try {
    const validado = leerMensajeEnj(msg);
    const cuerpo = validado ? escribirMensajeEnj(validado) : msg;
    const texto = JSON.stringify(cuerpo);
    return typeof texto === "string" ? texto : null;
  } catch {
    return null;
  }
}

export function crearTransporteEnj(puerto: PuertoMalla): TransporteEnj {
  return {
    enviar(par, via, msg) {
      try {
        const texto = serializarMensaje(msg);
        if (!texto || tamanoTexto(texto) > LIMITE_ENVIO) return;
        puerto.enviarTexto(par, via, texto);
      } catch {
        return;
      }
    },
  };
}

export function conectarSesion(
  sesion: Pick<SesionEnjambre, "alMensaje">,
  puerto: PuertoMalla,
): () => void {
  try {
    return puerto.alTexto((par, via, texto) => {
      try {
        if (!texto.startsWith("{") || tamanoTexto(texto) > LIMITE_ENTRADA) return;
        let objeto: unknown;
        try {
          objeto = JSON.parse(texto);
        } catch {
          return;
        }
        const resultado = sesion.alMensaje(par, via ?? "", objeto);
        void resultado.catch(() => {});
      } catch {
        return;
      }
    });
  } catch {
    return () => {};
  }
}

export function viasDeEnlaces(
  enlaces: readonly { id: string; tipo: string; mbps?: number; costo?: boolean }[],
): ViaInfo[] {
  return enlaces.map((enlace) => ({
    id: enlace.id,
    lana: enlace.tipo,
    capacidadKbps:
      typeof enlace.mbps === "number" && Number.isFinite(enlace.mbps) && enlace.mbps > 0
        ? enlace.mbps * 1000
        : null,
    latenciaMs: null,
    ...(enlace.costo === undefined ? {} : { costo: enlace.costo ? 1 : 0 }),
  }));
}
