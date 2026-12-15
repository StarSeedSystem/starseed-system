import type { PaqueteIdioma } from "./formato";
import { trocear, reunir, type Trozo } from "./compartir";
import { validarPaquete } from "./validar";

export type MensajeIdioma =
  | {
      k: "idioma-oferta";
      v: 1;
      codigo: string;
      nombre: string;
      trozos: number;
      digest: string;
      bytes: number;
    }
  | {
      k: "idioma-pedir";
      v: 1;
      digest: string;
      desde: number;
    }
  | {
      k: "idioma-trozo";
      v: 1;
      digest: string;
      n: number;
      datos: string;
    };

export function leerMensajeIdioma(x: unknown): MensajeIdioma | null {
  if (typeof x !== "object" || x === null) return null;
  const m = x as Record<string, unknown>;

  if (m.v !== 1) return null;

  if (m.k === "idioma-oferta") {
    if (
      typeof m.codigo !== "string" ||
      typeof m.nombre !== "string" ||
      typeof m.trozos !== "number" ||
      typeof m.digest !== "string" ||
      typeof m.bytes !== "number"
    ) {
      return null;
    }
    if (m.trozos <= 0 || m.trozos > 4096) return null;
    if (m.bytes <= 0 || m.bytes > 64 * 1024 * 1024) return null;
    return {
      k: "idioma-oferta",
      v: 1,
      codigo: m.codigo,
      nombre: m.nombre,
      trozos: m.trozos,
      digest: m.digest,
      bytes: m.bytes,
    };
  }

  if (m.k === "idioma-pedir") {
    if (
      typeof m.digest !== "string" ||
      typeof m.desde !== "number"
    ) {
      return null;
    }
    if (m.desde < 0) return null;
    return {
      k: "idioma-pedir",
      v: 1,
      digest: m.digest,
      desde: m.desde,
    };
  }

  if (m.k === "idioma-trozo") {
    if (
      typeof m.digest !== "string" ||
      typeof m.n !== "number" ||
      typeof m.datos !== "string"
    ) {
      return null;
    }
    if (m.n < 0 || m.n > 4096) return null;
    // 32 KiB en base64 equivale a aprox 32 * 4 / 3 = 42667 caracteres
    if (m.datos.length > 43000) return null;
    try {
      const binario = atob(m.datos);
      if (binario.length > 32 * 1024) return null;
    } catch {
      return null;
    }
    return {
      k: "idioma-trozo",
      v: 1,
      digest: m.digest,
      n: m.n,
      datos: m.datos,
    };
  }

  return null;
}

export function ofertaDe(paquete: PaqueteIdioma, tamano = 16384): MensajeIdioma {
  const trozosLista = trocear(paquete, tamano);
  const json = JSON.stringify(paquete);
  const bytes = new TextEncoder().encode(json).length;
  return {
    k: "idioma-oferta",
    v: 1,
    codigo: paquete.codigo,
    nombre: paquete.nombre,
    trozos: trozosLista.length,
    digest: paquete.hash,
    bytes,
  };
}

export function trozosParaEnviar(
  paquete: PaqueteIdioma,
  desde = 0,
  max = 8
): MensajeIdioma[] {
  const trozosLista = trocear(paquete);
  const seleccion = trozosLista.slice(desde, desde + max);
  return seleccion.map((t) => ({
    k: "idioma-trozo",
    v: 1,
    digest: t.hashPaquete,
    n: t.indice,
    datos: t.datos,
  }));
}

export class Receptor {
  private validarFn: (p: unknown) => boolean;
  private recepciones: Map<
    string,
    {
      trozosMap: Map<number, Trozo>;
      total: number;
      codigo: string;
      nombre: string;
    }
  > = new Map();

  constructor(validar: (p: unknown) => boolean) {
    this.validarFn = validar;
  }

  alMensaje(
    m: MensajeIdioma
  ):
    | { estado: "oferta"; paquete?: PaqueteIdioma; falta?: number[]; error?: string }
    | { estado: "recibiendo"; paquete?: PaqueteIdioma; falta?: number[]; error?: string }
    | { estado: "completo"; paquete?: PaqueteIdioma; falta?: number[]; error?: string }
    | { estado: "error"; paquete?: PaqueteIdioma; falta?: number[]; error?: string } {
    if (m.k === "idioma-oferta") {
      if (m.trozos > 4096) {
        return { estado: "error", error: "Oferta rechazada: demasiados trozos" };
      }
      if (this.recepciones.has(m.digest)) {
        return { estado: "error", error: "Oferta rechazada: digest ya en curso" };
      }
      this.recepciones.set(m.digest, {
        trozosMap: new Map(),
        total: m.trozos,
        codigo: m.codigo,
        nombre: m.nombre,
      });
      const falta = Array.from({ length: m.trozos }, (_, i) => i);
      return { estado: "oferta", falta };
    }

    if (m.k === "idioma-trozo") {
      const rec = this.recepciones.get(m.digest);
      if (!rec) {
        return { estado: "error", error: "Trozo recibido sin oferta previa o digest desconocido" };
      }
      if (m.n < 0 || m.n >= rec.total) {
        return { estado: "error", error: "Trozo con índice fuera de rango" };
      }
      if (!rec.trozosMap.has(m.n)) {
        rec.trozosMap.set(m.n, {
          indice: m.n,
          total: rec.total,
          hashPaquete: m.digest,
          datos: m.datos,
        });
      }

      const falta: number[] = [];
      for (let i = 0; i < rec.total; i++) {
        if (!rec.trozosMap.has(i)) falta.push(i);
      }

      if (falta.length === 0) {
        const trozosArr = Array.from(rec.trozosMap.values());
        // Reunir y validar
        // Usamos una función sincrónica o asincrónica mediante reunidos
        // Como reunite es async, aquí el método alMensaje es sincrónico según firma solicitada:
        // "constructor(validar: (p: unknown) => boolean); alMensaje(m: MensajeIdioma): ..."
        // Nota: validar en Receptor es una función síncrona o asíncrona? El enunciado dice: `constructor(validar: (p: unknown) => boolean)`
        const trozosSorted = [...trozosArr].sort((a, b) => a.indice - b.indice);
        let binario = "";
        try {
          for (const t of trozosSorted) {
            const bin = atob(t.datos);
            binario += bin;
          }
          const paqueteBruto = JSON.parse(binario);
          const valido = this.validarFn(paqueteBruto);
          if (!valido || paqueteBruto.hash !== m.digest) {
            this.recepciones.delete(m.digest);
            return { estado: "error", error: "El paquete no pasó la validación o el hash no coincide" };
          }
          this.recepciones.delete(m.digest);
          return { estado: "completo", paquete: paqueteBruto as PaqueteIdioma };
        } catch {
          this.recepciones.delete(m.digest);
          return { estado: "error", error: "Error al ensamblar o parsear el paquete de idioma" };
        }
      }

      return { estado: "recibiendo", falta };
    }

    return { estado: "error", error: "Mensaje no soportado en receptor" };
  }
}

export function textoConfirmar(
  m: Extract<MensajeIdioma, { k: "idioma-oferta" }>,
  de: string
): string {
  const mb = (m.bytes / (1024 * 1024)).toFixed(2);
  return `${de} quiere compartirte el idioma ${m.nombre} (${mb} MB). Solo se instala si lo aceptas.`;
}
