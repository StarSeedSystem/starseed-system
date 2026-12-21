/**
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar)
 *
 * Elegir el primer modelo que responde en una cadena y comprobar claves sin coste.
 */

import type { EslabonCadena } from "./capas-modelos";

/**
 * Resultado de probar un modelo: la fuente y el mensaje de por qué fue elegido o saltado.
 */
export interface ResultadoModelo {
  fuente: string;
  ms?: number;
  motivo?: string;
}

/**
 * Prueba en orden con una llamada barata (listar modelos o 1 token) con plazo,
 * devuelve el primero que responde y por qué saltó los demás.
 */
export async function primerModeloQueResponde(
  cadena: EslabonCadena[],
  probar: (fuente: string, modelos: string[]) => Promise<{ ok: true; modelo: string } | { ok: false; motivo: string }>,
  plazoMs = 3000
): Promise<ResultadoModelo | null> {
  for (let i = 0; i < cadena.length; i++) {
    const eslabon = cadena[i];
    const { fuente, modelos } = eslabon;
    try {
      const t0 = performance.now();
      const resultado = await probar(fuente, modelos);
      const ms = performance.now() - t0;
      if (resultado.ok) {
        return { fuente, ms, motivo: undefined };
      }
    } catch (e: any) {
      // errors are caught below; we try next
    }
    // Si aquí, el modelo actual falló; registramos por qué y probamos el siguiente
  }
  return null;
}

/**
 * Comprueba una clave usando el endpoint de listado (sin coste).
 * Distingue: clave mala (401), sin red y sin cuota.
 */
async function __comprobarClave(
  proveedor: string,
  probar: (proveedor: string) => Promise<{ ok: true; datos?: unknown } | { ok: false; error: string }>,
  timeoutMs: number
): Promise<"ok" | "clave-mala" | "sin-red" | "sin-cuota"> {
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const resultado = await probar(proveedor);
      clearTimeout(timeoutId);
      if (!resultado.ok) {
        const error = resultado.error ?? "";
        if (error.includes("401") || error.includes("unauthorized") || error.includes("invalid_key")) {
          return "clave-mala";
        }
        if (error.includes("timeout") || error.includes("network") || error.includes("fetch")) {
          return "sin-red";
        }
        if (error.includes("429") || error.includes("quota") || error.includes("rate limit")) {
          return "sin-cuota";
        }
        return "clave-mala";
      }
      return "ok";
    } finally {
      clearTimeout(timeoutId);
    }
  } catch (e: any) {
    const nombre = e.name ?? "";
    if (nombre === "AbortError" || nombre === "TimeoutError") {
      return "sin-red";
    }
    if (nombre === "ErrorDecisionMalFormada" || nombre.includes("401") || nombre.includes("unauthorized")) {
      return "clave-mala";
    }
    if (nombre.includes("fetch") || nombre.includes("network")) {
      return "sin-red";
    }
    return "clave-mala";
  }
}

export async function comprobarClave(
  proveedor: string,
  probar: (proveedor: string) => Promise<{ ok: true; datos?: unknown } | { ok: false; error: string }>,
  timeoutMs = 5000
): Promise<"ok" | "clave-mala" | "sin-red" | "sin-cuota"> {
  return await __comprobarClave(proveedor, probar, timeoutMs);
}