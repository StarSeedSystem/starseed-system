/**
 * CTL1124C · decide el modo de captura de pantalla: fluido (WebRTC/gstreamer) o malla (pedir cuadro a cuadro).
 * Complementa fuente-pantalla.ts con tipos, constantes y funciones auxiliares.
 *
 * Regla: si la sonda dice que se puede (gstreamer=si vp8_webrtc=si), el modo por defecto es fluido.
 * El modo malla es solo respaldo cuando el fluido falla, dejando escrito el motivo exacto.
 * El primer cuadro no debe tardar más de 2 s en red local.
 */

import type { NivelCuadro } from "./ritmo-pantalla";

/** Modo de captura de pantalla. */
export type ModoCaptura = "fluido" | "malla";

/** Por qué se eligió un modo u otro (usado en el registro y diagnóstico). */
export type RazonModo =
  | "sonda-fluida-disponible"      // La sonda confirmó que gstreamer+vp8_webrtc funciona
  | "web-rtc-usable"               // El navegador/controlador tiene WebRTC usable
  | "linux-sin-gstreamer"          // Linux sin GStreamer/VP8 por WebRTC
  | "macos-sin-webrtc"             // macOS controlado sin WebRTC usable
  | "aparato-sin-proyeccion"       // El aparato controlado no soporta proyección de pantalla
  | "modo-respaldo-fluida-fallida" // Caída al modo malla por fallo de la fluida
  | "prim-cuadro-tiempo-excedido"; // Primer cuadro tardó más de 2 s

/** Estado medido del primer cuadro en red local. */
export interface PrimerCuadroLocal {
  t0: number;          // Cuándo se pidió la pantalla
  t1: number;          // Cuándo llegó el primer cuadro
  motivo: RazonModo;   // Por qué se tardó tanto (o poco)
  excedido: boolean;   // Si tardó más de 2 s
}

/** Decide el modo de captura basándose en las capacidades del sistema.
 *  Si la sonda dice que se puede (gstreamer=si vp8_webrtc=si), modo fluido.
 *  Si no, modo malla como respaldo, con el motivo exacto.
 */
export function decidirModoCaptura(
  so: string,           // Sistema operativo del aparato controlado: "linux", "macos", etc.
  hayWebRtc: boolean,   // Si el controlador tiene WebRTC usable (RTCPeerConnection + gstreamer/vp8)
  sondaOk?: boolean    // Resultado de la sonda gstreamer: undefined=no sondeado, true=fluida ok, false=fluida fallo
): { modo: ModoCaptura; razon: RazonModo } {
  // Si la sonda confirmó que la fluida funciona, modo fluido por defecto
  if (sondaOk === true) {
    return {
      modo: "fluido",
      razon: "sonda-fluida-disponible",
    };
  }

  // Si WebRTC es usable en el controlador, modo fluido
  if (hayWebRtc) {
    return {
      modo: "fluido",
      razon: "web-rtc-usable",
    };
  }

  // Modo malla: determinar la razón exacta
  let razon: RazonModo;
  if (so === "linux") {
    razon = "linux-sin-gstreamer";
  } else if (so === "macos") {
    razon = "macos-sin-webrtc";
  } else {
    razon = "aparato-sin-proyeccion";
  }

  return {
    modo: "malla",
    razon,
  };
}

/** Registra y devuelve información del primer cuadro en red local. */
export function medirPrimerCuadroLocal(t0: number, t1: number, motivo: RazonModo): PrimerCuadroLocal {
  const tiempoMs = t1 - t0;
  const excedido = tiempoMs > TIEMPO_MAX_PRIMER_CUADRO_MS; // 2 segundos
  return {
    t0,
    t1,
    motivo,
    excedido,
  };
}

/** Asegura que en modo malla, un "cuadro-cambiado" no cueste una vuelta entera.
 *  La respuesta debe traer ya el cuadro nuevo (o no haya el cuadro a una versión que caduca),
 *  de modo que la entrega se acerque al objetivo de ≥5 cuadros/s en red local.
 */
export function validarRespuestaMalla(
  numeroAnterior: number,
  numeroActual: number,
  caducado: boolean
): { valido: boolean; motivo?: string } {
  if (caducado) {
    return { valido: false, motivo: "cuadro-cambiado-caducado-el-aparato-volver-a-pedir" };
  }
  if (numeroActual <= numeroAnterior) {
    return { valido: false, motivo: "cuadro-cambiado-numero-no-avanzado" };
  }
  return { valido: true };
}

/** Niveles de cuadro disponibles (de mejor a peor) - reexportado desde ritmo-pantalla.ts */
export { NIVELES_CUADRO } from "./ritmo-pantalla";

/** Cuadros que se promedian antes de decidir el ritmo - reexportado desde ritmo-pantalla.ts */
export { CUADROS_POR_MEDIDA, MEDIDAS_PARA_BAJAR, MEDIDAS_PARA_SUBIR } from "./ritmo-pantalla";

/** Objetivo de cuadros por segundo por la malla en red local. */
export const FPS_OBJETIVO_MALLA = 5;

/** Gracia ms antes de exigir modo malla en Linux (para que la persona configure). */
export const GRACIA_MALLA_MS = 30_000;

/** Vigencia ms de la decisión de modo malla tras la última petición. */
export const VIGENCIA_MALLA_MS = 8_000;

/** Tiempo máximo que debe tardar el primer cuadro en red local. */
export const TIEMPO_MAX_PRIMER_CUADRO_MS = 2000;

/** Tipo de número de cuadro para comparar (el primer número es 0). */
export type NumeroCuadro = number;