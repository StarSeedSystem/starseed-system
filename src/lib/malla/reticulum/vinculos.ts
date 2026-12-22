/**
 * malla/reticulum/vinculos — de quién es cada dirección Reticulum, y su código QR (DSM1222C · 2026-12-22).
 * ═════════════════════════════════════════════════════════════════════════════════════════════
 * Guarda dirección (32 hex) → aparato para la opción `vinculos` de `crearConectorReticulum`. Solo hay dos entradas:
 *  · `porMensajeSellado`: un mensaje abierto por la capa sellada y firmado por un aparato que ya se conoce;
 *  · `porQr`: la persona leyó el código y lo confirmó.
 * La dirección de vuelta de una trama la declara quien envía: NO prueba nada y aquí no entra.
 * Una dirección vinculada no cambia de aparato sin quitarla antes. Lo que la persona quita no vuelve por un
 * mensaje repetido: solo con otro QR confirmado. Nada lanza.
 */

import { fpOf } from "@/ai/astraura/mesh/mesh-identity";
import type { OfertaAbierta } from "@/lib/malla/cifrado-archivo";
import { deHex } from "@/lib/malla/conectores/motor-reticulum";
import type { AlcanceEnlace } from "@/lib/malla/eleccion-enlace";
import { safeGet, safeSet } from "@/lib/safe-storage";

export const CLAVE_VINCULOS_RETICULUM = "starseed.malla.reticulum.vinculos.v1";
export const MAX_VINCULOS = 128;
const PREFIJO_QR = "starseed-rns:1:";
const CAMPOS = ["syncDeviceId", "neuronDeviceId", "uid"] as const;

/** `guardar` devuelve true solo si quedó en disco. */
export interface AlmacenVinculos { leer(clave: string): string | null; guardar(clave: string, valor: string): boolean }
interface Estado { vinculos: Record<string, AlcanceEnlace>; quitadas: string[] }

/** «sin-guardar»: no quedó en disco; se perderá al cerrar. */
export type ResultadoVinculo = "vinculado" | "ya-estaba" | "rechazado" | "ocupado" | "quitado" | "lleno" | "sin-guardar";

export interface VinculosReticulum {
  /** Para la opción `vinculos` del conector. */
  mapa(): Record<string, AlcanceEnlace>;
  /**
   * `texto`: formato del QR, sacado de la parte FIRMADA del mensaje. `firmante`: el que da `abrirOferta` (null = en claro
   * o sin firma: no vale). `aparatoDe`: huella → aparato que esta neurona YA conoce.
   */
  porMensajeSellado(m: { texto: unknown; firmante: OfertaAbierta["firmante"] }, aparatoDe: (huella: string) => AlcanceEnlace | null): Promise<ResultadoVinculo>;
  porQr(texto: unknown, alcanza: AlcanceEnlace, confirmado: boolean): ResultadoVinculo;
  /** true si había un vínculo y el cambio quedó guardado. */
  quitar(direccion: string): boolean;
}

/** Texto del QR de la dirección propia: sin nombre ni cuenta. null si no es una dirección. */
export function textoQrReticulum(direccion: string): string | null {
  return deHex(direccion) ? PREFIJO_QR + direccion.toLowerCase() : null;
}

/** Dirección (32 hex en minúscula) de un QR de StarSeed; null ante cualquier otra cosa. */
export function leerQrReticulum(texto: unknown): string | null {
  if (typeof texto !== "string" || !texto.startsWith(PREFIJO_QR)) return null;
  const hex = texto.slice(PREFIJO_QR.length);
  return deHex(hex) ? hex.toLowerCase() : null;
}

/** Solo ids de un aparato o persona concretos: una dirección Reticulum nunca es difusión. null si no queda ninguno. */
function limpiar(x: unknown): AlcanceEnlace | null {
  const o = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
  const ids = CAMPOS.filter((c) => typeof o[c] === "string" && o[c]).map((c) => [c, o[c]]);
  return ids.length ? (Object.fromEntries(ids) as AlcanceEnlace) : null;
}

/** ¿Hablan del mismo? Comparten algún id y ninguno se contradice. */
const compatibles = (a: AlcanceEnlace, b: AlcanceEnlace): boolean =>
  CAMPOS.some((c) => a[c] && a[c] === b[c]) && CAMPOS.every((c) => !a[c] || !b[c] || a[c] === b[c]);

export function crearVinculosReticulum(almacen: AlmacenVinculos = { leer: safeGet, guardar: safeSet }): VinculosReticulum {
  function leer(): Estado {
    const e: Estado = { vinculos: {}, quitadas: [] };
    try {
      const o = JSON.parse(almacen.leer(CLAVE_VINCULOS_RETICULUM) ?? "null") as { vinculos?: unknown; quitadas?: unknown } | null;
      for (const [dir, v] of Object.entries(o?.vinculos ?? {}).slice(0, MAX_VINCULOS)) {
        const alcanza = limpiar(v);
        if (alcanza && deHex(dir)) e.vinculos[dir.toLowerCase()] = alcanza;
      }
      if (Array.isArray(o?.quitadas)) e.quitadas = o.quitadas.filter((d): d is string => typeof d === "string" && !!deHex(d));
    } catch {
      /* datos rotos: como si no hubiera nada */
    }
    return e;
  }
  const guardar = (e: Estado) => almacen.guardar(CLAVE_VINCULOS_RETICULUM, JSON.stringify({ ...e, quitadas: e.quitadas.slice(-MAX_VINCULOS) }));

  function vincular(dir: string | null, destino: unknown, porPersona: boolean): ResultadoVinculo {
    const nuevo = limpiar(destino);
    if (!dir || !nuevo) return "rechazado";
    const e = leer();
    if (!porPersona && e.quitadas.includes(dir)) return "quitado";
    const previo = e.vinculos[dir];
    if (previo && !compatibles(previo, nuevo)) return "ocupado";
    if (previo && CAMPOS.every((c) => !nuevo[c] || previo[c])) return "ya-estaba";
    if (!previo && Object.keys(e.vinculos).length >= MAX_VINCULOS) return "lleno";
    e.vinculos[dir] = { ...previo, ...nuevo };
    e.quitadas = e.quitadas.filter((d) => d !== dir);
    return guardar(e) ? "vinculado" : "sin-guardar";
  }

  return {
    mapa: () => leer().vinculos,
    async porMensajeSellado({ texto, firmante }, aparatoDe) {
      const dir = leerQrReticulum(texto);
      if (!dir || !firmante) return "rechazado";
      // La huella `fp` la escribe quien envía: se recalcula de la clave con la que se comprobó la firma.
      const huella = await fpOf(firmante.pub);
      return huella && huella === firmante.fp ? vincular(dir, aparatoDe(huella), false) : "rechazado";
    },
    porQr: (texto, alcanza, confirmado) => (confirmado === true ? vincular(leerQrReticulum(texto), alcanza, true) : "rechazado"),
    quitar(direccion) {
      const dir = direccion.toLowerCase();
      const e = leer();
      if (!deHex(dir) || !e.vinculos[dir]) return false;
      delete e.vinculos[dir];
      e.quitadas.push(dir);
      return guardar(e);
    },
  };
}
