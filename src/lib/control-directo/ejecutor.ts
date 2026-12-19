/**
 * Ejecutor para control directo de Astraura (Freefall).
 * Convierte acciones de la gramática en acciones:
 * 1. dentro de StarSeed OS → bus del Mausbot
 * 2. neurona fuera del OS → comandos nativos de Tauri
 * 3. otra neurona → canal del control remoto
 * Puro, sin `node:*`, inyectable.
 */

import type { AccionControl } from "../control-directo/compuerta";

export interface DestinoEjecucion {
  tipo: "interno-os" | "nativo-tauri" | "control-remoto";
  config?: any;
}

export type BusMausbot = (accion: AccionControl) => Promise<boolean>;
export type NativoTauri = (accion: AccionControl) => Promise<boolean>;
export type CanalControlRemoto = (accion: AccionControl) => Promise<boolean>;

export interface DependenciasEjecutor {
  busMausbot: BusMausbot;
  nativoTauri: NativoTauri;
  canalRemoto: CanalControlRemoto;
}

export async function ejecutarAccion(
  accion: AccionControl,
  destino: DestinoEjecucion,
  deps: DependenciasEjecutor
): Promise<{ ok: boolean; error?: string }> {
  try {
    switch (destino.tipo) {
      case "interno-os":
        const okInterno = await deps.busMausbot(accion);
        return { ok: okInterno };

      case "nativo-tauri":
        const okNativo = await deps.nativoTauri(accion);
        return { ok: okNativo };

      case "control-remoto":
        const okRemoto = await deps.canalRemoto(accion);
        return { ok: okRemoto };

      default:
        return { ok: false, error: "Destino no soportado" };
    }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Error desconocido" };
  }
}
