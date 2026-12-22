/* Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar) */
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

// ── Barge-in: interrumpir voz de Astraura al hablar encima ────────────────────

import type { MontajeInterrupcion, OpcionesMontaje } from "@/lib/aurora/interrumpir-por-voz";
import { montarInterrupcionPorVoz } from "@/lib/aurora/interrumpir-por-voz";
import { pararVozStarSeed } from "@/lib/aurora/voz-starseed/motor";

/** Opciones para activar/desactivar la interrupción por voz (barge-in). */
export interface OpcionesBargeIn {
  /** Callback cuando se detecta interrupción: corta la voz y para la sesión. */
  alInterrumpir: () => void;
  /** Momento en que Astraura empezó a hablar (performance.now()). */
  inicioHabla: number;
  /** `true` si está en móvil (afecta ventana de eco). */
  movil?: boolean;
  /** Latencia de salida de audio en ms (para ventana de eco). */
  latenciaSalidaMs?: number;
}

/** Controla el montaje de interrupción por voz (barge-in). */
export interface ControlBargeIn {
  /** Activa la escucha de interrupción mientras Astraura habla. */
  activar: (opciones: OpcionesBargeIn) => Promise<void>;
  /** Desactiva y limpia el montaje. */
  desactivar: () => void;
  /** Si hay un montaje activo. */
  activo: boolean;
}

let montajeActual: MontajeInterrupcion | null = null;

/** Crea el controlador de barge-in para una sesión. */
export function crearControlBargeIn(): ControlBargeIn {
  return {
    get activo() {
      return montajeActual !== null;
    },
    async activar(opciones: OpcionesBargeIn) {
      if (montajeActual) return; // ya activo
      try {
        montajeActual = await montarInterrupcionPorVoz({
          alInterrumpir: () => {
            // 1. Cortar la voz de Astraura
            void pararVozStarSeed();
            // 2. Notificar al callback (para la sesión)
            try { opciones.alInterrumpir(); } catch { /* */ }
          },
          movil: opciones.movil,
          inicioHabla: opciones.inicioHabla,
        });
      } catch {
        montajeActual = null;
      }
    },
    desactivar() {
      if (montajeActual) {
        montajeActual.soltar();
        montajeActual = null;
      }
    },
  };
}

/** Función de conveniencia: activa barge-in y devuelve función de limpieza. */
export async function conBargeIn(opciones: OpcionesBargeIn): Promise<() => void> {
  const control = crearControlBargeIn();
  await control.activar(opciones);
  return () => control.desactivar();
}
