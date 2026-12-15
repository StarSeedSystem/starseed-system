import type { PaqueteIdioma } from "./formato";
import { validarPaquete } from "./validar";
import { trocear, reunir, type Trozo } from "./compartir";

export type MensajeIdioma =
  | { k: "idioma-oferta"; v: 1; codigo: string; nombre: string; trozos: number; digest: string; bytes: number }
  | { k: "idioma-pedir"; v: 1; digest: string; desde: number }
  | { k: "idioma-trozo"; v: 1; digest: string; n: number; datos: string };

export function leerMensajeIdioma(x: unknown): MensajeIdioma | null {
  if (typeof x !== "object" || x === null) return null;
  const m = x as Record<string, unknown>;
  if (!("k" in m)) return null;
  const tipo = m.k as string;
  if (tipo === "idioma-oferta") {
    if (m.v !== 1 || typeof m.codigo !== "string" || typeof m.nombre !== "string" || typeof m.trozos !== "number" || typeof m.digest !== "string" || typeof m.bytes !== "number") return null;
    if (m.trozos < 1 || m.trozos > 4096 || m.bytes > 64 * 1024 * 1024) return null;
    return { k: "idioma-oferta", v: 1, codigo: String(m.codigo), nombre: String(m.nombre), trozos: Number(m.trozos), digest: String(m.digest), bytes: Number(m.bytes) };
  }
  if (tipo === "idioma-pedir") {
    if (m.v !== 1 || typeof m.digest !== "string" || typeof m.desde !== "number" || m.desde < 0) return null;
    return { k: "idioma-pedir", v: 1, digest: String(m.digest), desde: Number(m.desde) };
  }
  if (tipo === "idioma-trozo") {
    if (m.v !== 1 || typeof m.digest !== "string" || typeof m.n !== "number" || typeof m.datos !== "string") return null;
    if (m.n < 0 || m.datos.length > 32 * 1024) return null;
    return { k: "idioma-trozo", v: 1, digest: String(m.digest), n: Number(m.n), datos: String(m.datos) };
  }
  return null;
}

export function ofertaDe(paquete: PaqueteIdioma): MensajeIdioma {
  const trozos = trocear(paquete);
  const bytes = new TextEncoder().encode(JSON.stringify(paquete)).length;
  return { k: "idioma-oferta", v: 1, codigo: paquete.codigo, nombre: paquete.nombre, trozos: trozos.length, digest: paquete.hash, bytes };
}

export function trozosParaEnviar(paquete: PaqueteIdioma, desde = 0, max = 8): MensajeIdioma[] {
  const trozos = trocear(paquete);
  return trozos.slice(desde, desde + max).map((t, i) => ({
    k: "idioma-trozo" as const,
    v: 1,
    digest: paquete.hash,
    n: desde + i,
    datos: t.datos,
  }));
}

export class Receptor {
  private digestEnCurso: string | null = null;
  private trozosRecibidos: Map<number, string> = new Map();
  private trozosTotal: number = 0;

  constructor() {}

  async alMensaje(m: MensajeIdioma): Promise<{ estado: "oferta" | "recibiendo" | "completo" | "error"; paquete?: PaqueteIdioma; falta?: number[]; error?: string }> {
    if (m.k === "idioma-oferta") {
      if (m.trozos > 4096) return { estado: "error", error: "Oferta con más de 4096 trozos" };
      if (this.digestEnCurso !== null) return { estado: "error", error: "Digest ya en curso" };
      this.digestEnCurso = m.digest;
      this.trozosRecibidos.clear();
      this.trozosTotal = m.trozos;
      return { estado: "oferta" };
    }
    if (m.k === "idioma-trozo") {
      if (this.digestEnCurso === null) return { estado: "error", error: "No hay oferta activa" };
      if (m.n < 0 || m.n >= this.trozosTotal) return { estado: "recibiendo" };
      if (this.trozosRecibidos.has(m.n)) return { estado: "recibiendo" };
      this.trozosRecibidos.set(m.n, m.datos);
      if (this.trozosRecibidos.size < this.trozosTotal) {
        const faltan: number[] = [];
        for (let i = 0; i < this.trozosTotal; i++) if (!this.trozosRecibidos.has(i)) faltan.push(i);
        return { estado: "recibiendo", falta: faltan };
      }
      const trozosParaReunir: Trozo[] = [];
      for (let i = 0; i < this.trozosTotal; i++) {
        const dato = this.trozosRecibidos.get(i);
        if (!dato) return { estado: "error", error: "Trozos incompletos" };
        trozosParaReunir.push({ indice: i, total: this.trozosTotal, hashPaquete: this.digestEnCurso!, datos: dato });
      }
      const resultado = await reunir(trozosParaReunir, this.digestEnCurso);
      if (resultado.ok === false) {
        this.digestEnCurso = null;
        this.trozosRecibidos.clear();
        return { estado: "error", error: resultado.motivo };
      }
      const validado = validarPaquete(resultado.paquete, { digest: this.digestEnCurso! });
      if (validado.ok === false) {
        this.digestEnCurso = null;
        this.trozosRecibidos.clear();
        return { estado: "error", error: validado.errores.join("; ") };
      }
      this.digestEnCurso = null;
      this.trozosRecibidos.clear();
      return { estado: "completo", paquete: validado.paquete };
    }
    if (m.k === "idioma-pedir") return { estado: "recibiendo" };
    return { estado: "error", error: "Tipo de mensaje desconocido" };
  }
}

export function textoConfirmar(m: Extract<MensajeIdioma, { k: "idioma-oferta" }>, de: string): string {
  const tamanoMB = Math.round(m.bytes / (1024 * 1024));
  return `${de} quiere compartirte el idioma ${m.nombre} (${tamanoMB} MB). Solo se instala si lo aceptas.`;
}