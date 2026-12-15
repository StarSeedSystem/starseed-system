import { validarPaquete } from "./validar";
import { reunir } from "./compartir";

export type MensajeIdioma =
  | { k: "idioma-oferta"; v: 1; codigo: string; nombre: string; trozos: number; digest: string; bytes: number }
  | { k: "idioma-pedir"; v: 1; digest: string; desde: number }
  | { k: "idioma-trozo"; v: 1; digest: string; n: number; datos: string };

export type PaqueteIdioma = {
  codigo: string;
  nombre: string;
  trozos: number;
  digest: string;
  bytes: number;
};

export function leerMensajeIdioma(x: unknown): MensajeIdioma | null {
  if (typeof x !== "object" || x === null) return null;
  const m = x as MensajeIdioma;
  if (m.k !== "idioma-oferta" && m.k !== "idioma-pedir" && m.k !== "idioma-trozo") return null;
  if (typeof m.v !== "number" || m.v !== 1) return null;
  if (typeof m.k === "string" && m.k === "idioma-oferta") {
    if (typeof m.codigo !== "string") return null;
    if (typeof m.nombre !== "string") return null;
    if (typeof m.trozos !== "number" || m.trozos < 1 || m.trozos > 4096) return null;
    if (typeof m.digest !== "string") return null;
    if (typeof m.bytes !== "number" || m.bytes < 0) return null;
    return m;
  }
  if (typeof m.k === "string" && m.k === "idioma-pedir") {
    if (typeof m.digest !== "string") return null;
    if (typeof m.desde !== "number" || m.desde < 0) return null;
    return m;
  }
  if (typeof m.k === "string" && m.k === "idioma-trozo") {
    if (typeof m.digest !== "string") return null;
    if (typeof m.n !== "number" || m.n < 0) return null;
    if (typeof m.datos !== "string") return null;
    try {
      atob(m.datos);
    } catch {
      return null;
    }
    if (m.datos.length > 32 * 1024) return null;
    return m;
  }
  return null;
}

export function ofertaDe(paquete: PaqueteIdioma): MensajeIdioma {
  const bytes = paquete.bytes ?? 0;
  return {
    k: "idioma-oferta",
    v: 1,
    codigo: paquete.codigo,
    nombre: paquete.nombre,
    trozos: paquete.trozos,
    digest: paquete.digest,
    bytes,
  };
}

export function trozosParaEnviar(
  paquete: PaqueteIdioma,
  desde = 0,
  max = 8
): MensajeIdioma[] {
  const total = paquete.trozos;
  const desdeL = Math.max(0, desde);
  if (desdeL >= total) return [];
  const cantidad = Math.min(max, total - desdeL);
  if (cantidad <= 0) return [];
  const resultado: MensajeIdioma[] = [];
  for (let i = desdeL; i < desdeL + cantidad; i++) {
    resultado.push({
      k: "idioma-trozo",
      v: 1,
      digest: paquete.digest,
      n: i,
      datos: "",
    });
  }
  return resultado;
}

export class Receptor {
  constructor(private validar: (p: unknown) => boolean) {}

  alMensaje(m: MensajeIdioma): {
    estado: "oferta" | "recibiendo" | "completo" | "error";
    paquete?: PaqueteIdioma;
    falta?: number[];
    error?: string;
  } {
    if (m.k === "idioma-oferta") {
      if (m.trozos > 4096) {
        return { estado: "error", error: "Oferta muy grande: más de 4096 trozos" };
      }
      if (this.validar(m)) {
        return {
          estado: "recibiendo",
          paquete: {
            codigo: m.codigo,
            nombre: m.nombre,
            trozos: m.trozos,
            digest: m.digest,
            bytes: m.bytes,
          },
        };
      }
      return { estado: "error", error: "Oferta inválida" };
    }

    if (m.k === "idioma-trozo") {
      if (m.n < 0 || m.n >= 9999) return { estado: "error", error: "Número de trozo fuera de rango" };
      return { estado: "recibiendo" };
    }

    if (m.k === "idioma-pedir") {
      return { estado: "recibiendo" };
    }

    return { estado: "error", error: "Mensaje desconocido" };
  }
}

export function textoConfirmar(m: Extract<MensajeIdioma, { k: "idioma-oferta" }>, de: string): string {
  const nombre = m.nombre;
  const mb = Math.ceil(m.bytes / 1024 / 1024);
  return `${de} quiere compartirte el idioma ${nombre} (${mb} MB). Solo se instala si lo aceptas.`;
}