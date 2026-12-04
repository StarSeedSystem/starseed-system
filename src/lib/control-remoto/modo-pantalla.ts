/**
 * CTL1130F · decisión de modo de captura de pantalla basada en sonda gstreamer
 * y disponibilidad de WebRTC.
 *
 * Decisión:
 *  - Si la sonda dice gstreamer=si vp8_webrtc=si → modo fluido (por defecto)
 *  - Si la sonda falla o no hay datos → modo malla (pedir cuadros) como respaldo
 *  - Al caer al respaldo, se anota el motivo exacto
 *
 * Para so=linux: webrtc=no cuando la sonda no confirma gstreamer+vp8_webrtc.
 * Para macOS como aparato controlado: siempre fluido por WebRTC, malla solo de respaldo.
 */

import { esModoMalla } from "./fuente-pantalla";
import { GRACIA_MALLA_MS, VIGENCIA_MALLA_MS } from "./fuente-pantalla";

export interface SondaGstreamer {
    gstreamer: boolean;
    vp8_webrtc: boolean;
    ms?: number;
}

/** Resultado de la decisión de modo con motivo si cayó en respaldo. */
export interface DecisionModo {
    /** 'fluido' o 'malla' */
    modo: 'fluido' | 'malla';
    /** Motivó por el cual se cayó al modo malla, o null si fue por defecto fluido. */
    motivo?: string;
}

/**
 * Decide el modo de captura basándose en:
 * 1. El sistema operativo del aparato controlado
 * 2. Si hay WebRTC disponible (RTCPeerConnection)
 * 3. El resultado de la sonda gstreamer (gstreamer=si y vp8_webrtc=si)
 *
 * La sonda toma precedencia: si dice que el vídeo fluido SÍ se puede,
 * el modo por defecto es fluido, con el de pedir cuadros solo como respaldo
 * cuando el fluido falla.
 *
 * @param so Sistema operativo ('linux', 'macos', 'windows', etc.)
 * @param hayWebRtc Si el aparato tiene WebRTC disponible
 * @param sonda Resultado de la sonda gstreamer (opcional; si no se provee,
 *   esModoMalla cae en la lógica original)
 */
export function decidirModo(
    so: string,
    hayWebRtc: boolean,
    sonda?: SondaGstreamer
): DecisionModo {
    // La sonda tiene prioridad: si gstreamer=si y vp8_webrtc=si, usar modo fluido
    if (sonda?.gstreamer === true && sonda.vp8_webrtc === true) {
        return { modo: 'fluido' };
    }

    // Sin sonda confiable: usar lógica original basándose en WebRTC y OS
    if (esModoMalla(so, hayWebRtc)) {
        const motivo = construirMotivoModoMalla(so, hayWebRtc, sonda);
        return { modo: 'malla', motivo };
    }

    return { modo: 'fluido' };
}

/**
 * Construye el motivo exacto cuando se cae al modo malla como respaldo.
 */
function construirMotivoModoMalla(
    so: string,
    hayWebRtc: boolean,
    sonda?: SondaGstreamer
): string | undefined {
    const partes: string[] = [];

    if (so === 'linux') {
        if (!hayWebRtc) {
            partes.push('webrtc=no');
        } else if (sonda?.gstreamer !== true) {
            partes.push('gstreamer=no');
        } else if (sonda?.vp8_webrtc !== true) {
            partes.push('vp8_webrtc=no');
        }
    } else if (so === 'macos') {
        // En macOS controlado, malla solo cuando WebRTC no está disponible
        if (!hayWebRtc) {
            partes.push('webrtc=no en aparato controlado');
        }
    }

    return partes.length > 0 ? partes.join(' ') : undefined;
}

/** Modo malla (pedir cuadros) con evitado de "cuadro-cambiado" sin vuelta perdida. */
export function modoMallaConRecuperacion(
    so: string,
    hayWebRtc: boolean,
    sonda?: SondaGstreamer
): { modo: 'malla'; motivo?: string; primerCuadroMs: number } {
    const decision = decidirModo(so, hayWebRtc, sonda);
    const primerCuadroMs = decision.modo === 'fluido' ? 0 : ESPERA_PRIMER_CUADRO_MS;

    return {
        modo: decision.modo as 'malla',
        motivo: decision.motivo,
        primerCuadroMs,
    };
}

/** CTL1124C: tiempo de espera al primer cuadro antes de darlo por parado. */
export const ESPERA_PRIMER_CUADRO_MS = 2_000;

/** CTL1124C: tiempo de gracia en modo malla antes de exigir fluido de nuevo. */
export const GRACIA_REMOLQUE_MS = 5_000;

/** Verifica si el primer cuadro llegó dentro del límite de 2s en red local. */
export function primerCuadroEnLiempo(ms: number): boolean {
    return ms <= ESPERA_PRIMER_CUADRO_MS;
}