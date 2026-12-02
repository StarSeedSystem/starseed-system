/**
 * VID1130F · modo de pantalla: decisión pura entre fluido (WebRTC/GStreamer) y malla (pantalla-cuadro).
 *
 * La sonda en el aparato controlado (Linux) mide `gstreamer` y `vp8_webrtc`. Si ambos son `true`
 * Y hay X11, la vía fluida (`gstreamer-vp8`) ESTÁ DISPONIBLE. El modo por defecto debe ser fluido,
 * con la malla como respaldo SOLO cuando el fluido falla, dejando escrito el motivo exacto.
 *
 * Módulo PURO (sin red, sin disco, sin procesos): lo importan el controlador y el aparato controlado.
 */

export type ModoPantalla = "fluido" | "malla";

export type CausaFallback =
    | "sin-webrtc-navegador"
    | "sin-gstreamer"
    | "sin-vp8-webrtc"
    | "sin-x11"
    | "negociacion-fallida"
    | "ice-fallido"
    | "sin-oferta"
    | "conexion-perdida"
    | "desconocida";

export interface SondaGstreamer {
    gstreamer: boolean;
    vp8_webrtc: boolean;
    x11: boolean;
}

export interface DecisionModo {
    modo: ModoPantalla;
    /** Motivo si el modo es "malla" (por qué NO se usa fluido). */
    motivo?: CausaFallback;
    /** Detalle humano para el registro. */
    detalle: string;
}

/**
 * Decide el modo de pantalla basándose en la sonda de GStreamer y la disponibilidad de WebRTC en el navegador.
 *
 * Reglas:
 * - Si NO hay RTCPeerConnection en el navegador → malla, motivo "sin-webrtc-navegador"
 * - Si la sonda dice que NO hay GStreamer → malla, motivo "sin-gstreamer"
 * - Si la sonda dice que NO hay VP8 WebRTC → malla, motivo "sin-vp8-webrtc"
 * - Si la sonda dice que NO hay X11 → malla, motivo "sin-x11"
 * - Si TODO está disponible → fluido (por defecto)
 *
 * La malla SOLO se usa como respaldo cuando el fluido falla en tiempo de ejecución.
 */
export function decidirModo(
    hayPeerConnection: boolean,
    sonda: SondaGstreamer | null
): DecisionModo {
    if (!hayPeerConnection) {
        return {
            modo: "malla",
            motivo: "sin-webrtc-navegador",
            detalle: "RTCPeerConnection no existe en este navegador",
        };
    }

    if (!sonda) {
        return {
            modo: "malla",
            motivo: "desconocida",
            detalle: "Sonda de GStreamer no disponible (aún no terminó o no se ejecutó)",
        };
    }

    if (!sonda.x11) {
        return {
            modo: "malla",
            motivo: "sin-x11",
            detalle: "No hay servidor X11 accesible",
        };
    }

    if (!sonda.gstreamer) {
        return {
            modo: "malla",
            motivo: "sin-gstreamer",
            detalle: "GStreamer no está instalado o no se detectó (gst-inspect-1.0 falló)",
        };
    }

    if (!sonda.vp8_webrtc) {
        return {
            modo: "malla",
            motivo: "sin-vp8-webrtc",
            detalle: "Faltan elementos de GStreamer para VP8/WebRTC (webrtcbin, vp8enc, rtpvp8pay, nicesrc, appsink, opusenc, videoconvert, ximagesrc)",
        };
    }

    return {
        modo: "fluido",
        detalle: "WebRTC + GStreamer + VP8 disponibles → pantalla fluida por defecto",
    };
}

/**
 * Registra el fallback a malla con el motivo exacto.
 * Se llama cuando la negociación WebRTC falla o la conexión se pierde.
 */
export function registrarFallback(
    causa: CausaFallback,
    detalleAdicional?: string
): string {
    const base = `Pantalla por cuadros: fallback a malla por ${causa}`;
    return detalleAdicional ? `${base} (${detalleAdicional})` : base;
}

/**
 * Parámetros para la petición de cuadro en modo malla que evitan la vuelta perdida por "cuadro-cambiado".
 *
 * En el modo actual, si el cuadro cambia entre la petición de la parte 0 y las partes siguientes,
 * el aparato controlado responde "cuadro-cambiado" y el controlador tiene que volver a pedir la parte 0.
 *
 * Solución: la petición incluye `desde` (el último número recibido) y el aparato controlado
 * SIEMPRE devuelve el cuadro MÁS NUEVO que sea > `desde`, sin atarse a un número concreto.
 * Así, si el cuadro cambió, la respuesta ya trae el nuevo (no "cuadro-cambiado").
 */
export interface ArgsCuadroMalla {
    /** Último número de cuadro recibido (el controlador pide "lo más nuevo después de este"). */
    desde: number;
    /** Qué parte se pide (0 = cabecera + primera parte del JPEG). */
    pide: number;
    /** Número de cuadro esperado (solo para validar partes 1..n-1 del MISMO cuadro). */
    num?: number;
    /** Nivel de calidad/tamaño (0 = máximo). */
    nivel: number;
    /** Tamaño máximo de parte (bytes). */
    maxParte: number;
}

/**
 * Respuesta del aparato controlado para modo malla sin vuelta perdida.
 *
 * - `nuevo: true` + `numero` + partes: hay un cuadro más nuevo que `desde`.
 * - `nuevo: false` + `numero`: no hay cuadro más nuevo (el último sigue siendo `numero`).
 * - NUNCA devuelve "cuadro-cambiado": si el cuadro cambió, devuelve el NUEVO con `nuevo: true`.
 */
export interface RespuestaCuadroMalla {
    nuevo: boolean;
    /** Número del cuadro que se entrega (si nuevo=true) o del último conocido (si nuevo=false). */
    numero: number;
    /** Ancho del cuadro (solo si nuevo=true). */
    ancho?: number;
    /** Alto del cuadro (solo si nuevo=true). */
    alto?: number;
    /** Parte 0 del JPEG (solo si nuevo=true y pide=0). */
    i?: number;
    /** Total de partes (solo si nuevo=true y pide=0). */
    n?: number;
    /** Tamaño total del JPEG (solo si nuevo=true y pide=0). */
    total?: number;
    /** SHA del JPEG completo (solo si nuevo=true y pide=0). */
    sha?: string;
    /** Datos de la parte pedida (solo si nuevo=true y pide>0). */
    datos?: string;
    /** Motivo si no hay cuadro nuevo (opcional, para diagnóstico). */
    motivo?: string;
}

/**
 * Construye los argumentos para pedir un cuadro en modo malla sin vuelta perdida.
 */
export function crearArgsCuadroMalla(
    desde: number,
    pide: number,
    nivel: number,
    maxParte: number,
    num?: number
): ArgsCuadroMalla {
    return { desde, pide, nivel, maxParte, ...(num !== undefined ? { num } : {}) };
}

/**
 * Tiempo máximo para el PRIMER cuadro en red local (2 segundos según contrato).
 * Si pasa este tiempo sin cuadro, hay un problema de negociación o captura.
 */
export const PRIMER_CUADRO_MAX_MS_LOCAL = 2_000;

/**
 * Verifica si el primer cuadro llegó dentro del plazo aceptable en red local.
 * Devuelve el tiempo esperado en ms (0 si ya había cuadros).
 */
export function verificarPrimerCuadro(
    cuadroLlego: boolean,
    tiempoEsperaMs: number
): { ok: boolean; tiempoMs: number; mensaje?: string } {
    if (cuadroLlego) {
        return { ok: true, tiempoMs: tiempoEsperaMs };
    }
    if (tiempoEsperaMs >= PRIMER_CUADRO_MAX_MS_LOCAL) {
        return {
            ok: false,
            tiempoMs: tiempoEsperaMs,
            mensaje: `Primer cuadro no llegó en ${PRIMER_CUADRO_MAX_MS_LOCAL} ms (esperó ${tiempoEsperaMs} ms). Posibles causas: negociación ICE lenta, captura bloqueada por permisos, o la sonda GStreamer aún no terminó.`,
        };
    }
    return { ok: true, tiempoMs: tiempoEsperaMs };
}