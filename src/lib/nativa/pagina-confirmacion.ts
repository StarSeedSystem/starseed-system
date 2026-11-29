/**
 * CAP1125C · confirmación de página tras un relevo de capa.
 * La página llama a este módulo al cargar para confirmar que arrancó.
 */

import { esAppNativa } from "./puente";
import {
  confirmarPaginaArrancada,
  consultarEstadoServidor,
} from "./estado-servidor-local";
import { etiquetaBuild } from "@/lib/pwa/build-corriendo";

const CLAVE_CONFIRMACION = "ss:pagina-confirmada-build";

interface EstadoConfirmacion {
  build: string;
  confirmada: boolean;
}

export function leerEstadoConfirmacion(): EstadoConfirmacion | null {
  try {
    const v = sessionStorage.getItem(CLAVE_CONFIRMACION);
    if (!v) return null;
    const parsed = JSON.parse(v);
    if (parsed.build && typeof parsed.confirmada === "boolean") {
      return parsed;
    }
  } catch {
    /* */
  }
  return null;
}

export function guardarEstadoConfirmacion(build: string, confirmada: boolean) {
  try {
    sessionStorage.setItem(CLAVE_CONFIRMACION, JSON.stringify({ build, confirmada }));
  } catch {
    /* */
  }
}

/** (CAP1125C) Al cargar la página: si hay un relevo sin confirmar, confirmarlo. */
export async function confirmarSiRelevo(
  buildActual: string | null,
  deps: { nativa: () => boolean; llamar: (cmd: string) => Promise<any> } = {
    nativa: esAppNativa,
    llamar: async (cmd) => {
      const r = await (window as any).__TAURI__.invoke(cmd);
      return { ok: true, valor: r };
    },
  },
  getBuild = etiquetaBuild,
): Promise<void> {
  if (!deps.nativa()) return;

  try {
    const e = await consultarEstadoServidor();
    const propia = getBuild();
    const estadoConfirmacion = leerEstadoConfirmacion();
    const ultimoRelevo = e?.relevo_build;

    // Si la build que corre es diferente a la última confirmada, o no hay histórico, confirmar
    if (!estadoConfirmacion || estadoConfirmacion.build !== propia) {
      if (ultimoRelevo && ultimoRelevo !== propia) {
        // Hay un relevo pendiente de confirmación desde otro build
        await confirmarPaginaArrancada(propia, deps);
        guardarEstadoConfirmacion(propia, true);
      } else if (!ultimoRelevo || ultimoRelevo === propia) {
        // No hay relevo pendiente o la build coincidía, marcar como confirmada
        guardarEstadoConfirmacion(propia, true);
      }
    } else if (!estadoConfirmacion.confirmada) {
      // Ya se confirmó antes en esta sesión
      guardarEstadoConfirmacion(propia, true);
    }
  } catch {
    // Si falla, no hacemos nada
  }
}