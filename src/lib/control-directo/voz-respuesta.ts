// Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar)

import { pareceClave } from "./campo-seguro";
import type { AjustesVozControl } from "./perfil";
import { speakWithConfiguredEngine, stopConfiguredEngine } from "@/lib/aurora/tts-oss/speak-router";

let respuestaActual: { stop: () => Promise<void> } | null = null;

export interface OpcionesHablarRespuesta {
  /** Motor de habla a usar (por defecto, `speakWithConfiguredEngine`). */
  hablar?: typeof speakWithConfiguredEngine;
  /** Si se debe cancelar la respuesta anterior (por defecto, true). */
  cancelarAnterior?: boolean;
}

async function cancelarRespuestaActual(): Promise<void> {
  if (respuestaActual) {
    await respuestaActual.stop();
    respuestaActual = null;
  }
  await stopConfiguredEngine();
}

function crearStopWrapper(): { stop: () => Promise<void> } {
  let stopped = false;
  return {
    stop: async () => {
      if (!stopped) {
        stopped = true;
        await stopConfiguredEngine();
      }
    },
  };
}

export async function hablarRespuesta(
  texto: string,
  ajustes: { voz: AjustesVozControl },
  hablar: typeof speakWithConfiguredEngine = speakWithConfiguredEngine,
  opciones: OpcionesHablarRespuesta = {}
): Promise<boolean> {
  const { voz } = ajustes;
  const { cancelarAnterior = true } = opciones;

  if (!voz.hablarRespuestas) return false;

  const limpio = (texto || "").trim();
  if (!limpio) return false;

  if (pareceClave(limpio)) return false;

  if (cancelarAnterior) {
    await cancelarRespuestaActual();
  }

  const stopWrapper = crearStopWrapper();
  respuestaActual = stopWrapper;

  try {
    const resultado = await hablar(limpio, {
      onStart: () => {},
      onEnd: () => {
        if (respuestaActual === stopWrapper) {
          respuestaActual = null;
        }
      },
    });
    return resultado;
  } catch {
    if (respuestaActual === stopWrapper) {
      respuestaActual = null;
    }
    return false;
  }
}

export async function detenerRespuestaActual(): Promise<void> {
  await cancelarRespuestaActual();
}
