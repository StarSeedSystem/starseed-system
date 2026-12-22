/**
 * conectores/norma-medio — medios que tienen norma o precio propio (DSM1222 · 2026-12-22).
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 * Al estudiar DataSlayerMedia aparecieron dos medios que no se pueden tratar como «uno más»:
 *
 *  · RADIOAFICIÓN (onda corta, 28 MHz…): llega a miles de kilómetros, pero las normas de radioaficionado
 *    piden licencia y PROHÍBEN cifrar. Un dato privado no puede ir nunca, y uno cifrado tampoco, aunque
 *    sea público: la pasarela abre el cifrado y el texto sale en claro para cualquiera.
 *  · SATÉLITE (Iridium): cada mensaje se paga. Nunca se gasta sin permiso.
 *
 * Ninguno de los dos se elige solo ni «porque no quedaba otro»: hace falta que la persona lo autorice
 * para ESE dato. Módulo puro; lo usa `planificador-vias.ts`.
 */

import type { NormaMedio, PrivacidadDato } from "./tipos";

/** Por qué este medio no puede llevar el dato (null = sí puede). */
export function motivoNorma(
  norma: NormaMedio | undefined,
  privacidad: PrivacidadDato,
  cifradoEnlace: "cifrado" | "sin-cifrar" | "pendiente" | undefined,
  autorizadas: readonly NormaMedio[] = [],
): string | null {
  if (!norma || norma === "libre") return null;
  if (norma === "radioaficion") {
    if (privacidad !== "publico") {
      return "radioafición: la norma prohíbe cifrar y todo sale en claro, así que solo puede llevar datos públicos";
    }
    if (cifradoEnlace === "cifrado" || cifradoEnlace === "pendiente") {
      return "radioafición: la norma no deja emitir datos cifrados";
    }
    if (!autorizadas.includes(norma)) {
      return "radioafición: hace falta licencia y tu permiso para este envío";
    }
    return null;
  }
  return autorizadas.includes(norma) ? null : "satélite: cada mensaje se paga y hace falta tu permiso para este envío";
}
