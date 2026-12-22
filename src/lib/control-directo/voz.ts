/* Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar) */
import { esPalabraDeParada } from "./voz-texto";
import { respuestaSiNo } from "./confirmacion-voz";
import { montarInterrupcionPorVoz, type MontajeInterrupcion } from "@/lib/aurora/interrumpir-por-voz";
import type { ControladorControlUI } from "./control-ui";

export function escucharPeticion(transcripcion: string): string {
  if (!transcripcion?.trim()) return "";
  let t = transcripcion.trim().toLowerCase();
  // Quita prefijos tipo "[ruido]" al inicio (corchetes y contenido)
  t = t.replace(/^\[[^\]]*\]\s*/, "").trim();
  // Quita cualquier otro corchete suelto restante
  t = t.replace(/[\[\]]/g, "").trim();
  // Reemplaza corridos de puntuación por espacio para no fusionar palabras
  t = t.replace(/[.,;!?]/g, " ").trim();
  return t;
}

export type OpcionesEscucha = {
  motor?: boolean;
  fuenteAudio?: string;
  alParcial?: (texto: string) => void;
  alFinal?: (texto: string) => void;
};

export function esComandoConocido(texto: string): boolean {
  const t = texto.trim().toLowerCase();
  const primerPalabra = t.split(/\s/)[0];
  const conocidos = new Set(["alta", "baja", "detener", "reanudar", "confirmar", "cancelar", "silencio", "empezar", "parar", "voz"]);
  return conocidos.has(primerPalabra);
}

/** Procesa una transcripción de voz durante una sesión corriendo.
 *  - Si hay pastilla de confirmación visible → responde con `respuestaSiNo` y llama a `confirmar()`.
 *  - Si es palabra de parada y la sesión corre → llama a `detener("Parada por voz")`.
 *  Devuelve `true` si la transcripción fue manejada (parada o confirmación), `false` si no. */
export function procesarTranscripcionVoz(transcripcion: string, controlador: ControladorControlUI): boolean {
  const estado = controlador.getSnapshot();
  if (!estado.corriendo) return false;

  const limpio = escucharPeticion(transcripcion).toLowerCase().trim();
  if (!limpio) return false;

  // 1. Confirmación por voz (FF-HAB-11..12): tiene prioridad sobre palabras de parada
  //    cuando hay una pastilla de confirmación visible (p.ej. "cancel" rechaza, no para).
  if (estado.pendiente && estado.pendiente.razon?.includes("confirmación")) {
    const respuesta = respuestaSiNo(limpio);
    if (respuesta === "si") {
      void controlador.confirmar(true);
      return true;
    }
    if (respuesta === "no") {
      void controlador.confirmar(false);
      return true;
    }
    // Si no es respuesta clara, sigue para ver si es palabra de parada
  }

  // 2. Palabra de parada (FF-VOZ-15..16): "para", "stop", "detente"...
  if (esPalabraDeParada(limpio)) {
    controlador.detener("Parada por voz");
    return true;
  }

  return false;
}

/** Montaje de interrupción por voz (barge-in): corta la voz de Astraura si la persona habla encima.
 *  Usa el oído local (micro) con `montarInterrupcionPorVoz` de Aurora.
 *  Devuelve `null` si no hay micro o permiso; si se monta, devuelve `{ soltar }` para limpiar. */
export async function montarBargeIn(
  opciones: { alInterrumpir: () => void; movil?: boolean; inicioHabla?: number }
): Promise<MontajeInterrupcion | null> {
  return montarInterrupcionPorVoz(opciones);
}