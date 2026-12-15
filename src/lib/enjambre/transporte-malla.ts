import { escribirMensajeEnj, leerMensajeEnj, type MensajeEnj } from "./protocolo";
import type { TransporteEnj, ViaInfo } from "./enjambre";
import type { SesionEnjambre } from "./enjambre";

export interface PuertoMalla {
  enviarTexto(par: string, via: string | null, texto: string): boolean;
  alTexto(cb: (par: string, via: string | null, texto: string) => void): () => void;
}

const LIMITE_ENVIO_KIB = 256;
const LIMITE_RECEPCION_KIB = 300;
const KIB = 1024;

export function crearTransporteEnj(puerto: PuertoMalla): TransporteEnj {
  return {
    enviar(par: string, via: string | null, msg: Record<string, unknown>): void {
      try {
        const serializado = escribirMensajeEnj(msg as unknown as MensajeEnj);
        const texto = JSON.stringify(serializado);
        if (texto.length > LIMITE_ENVIO_KIB * KIB) {
          return;
        }
        puerto.enviarTexto(par, via, texto);
      } catch {
        // El transporte nunca debería lanzar; si lo hace, el timeout del motor se encarga
      }
    },
  };
}

export function conectarSesion(
  sesion: Pick<SesionEnjambre, "alMensaje">,
  puerto: PuertoMalla,
): () => void {
  const desuscribir = puerto.alTexto((par: string, via: string | null, texto: string): void => {
    if (texto.length === 0 || texto[0] !== "{") return;
    if (texto.length > LIMITE_RECEPCION_KIB * KIB) return;
    let obj: unknown;
    try {
      obj = JSON.parse(texto);
    } catch {
      return;
    }
    const msg = leerMensajeEnj(obj);
    if (!msg) return;
    try {
      sesion.alMensaje(par, via ?? "", msg);
    } catch {
      // Los errores del motor no escapan
    }
  });
  return desuscribir;
}

export function viasDeEnlaces(
  enlaces: readonly { id: string; tipo: string; mbps?: number; costo?: boolean }[],
): ViaInfo[] {
  return enlaces.map((e) => ({
    id: e.id,
    lana: e.tipo,
    capacidadKbps: e.mbps !== undefined ? e.mbps * 1000 : null,
    latenciaMs: null,
    costo: e.costo === true ? 1 : e.costo === false ? 0 : undefined,
    fiabilidad: undefined,
  }));
}