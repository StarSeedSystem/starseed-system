/**
 * VID1130F · por qué la pantalla va por cuadros (respaldo) en vez de por vídeo. Módulo PURO.
 *
 * La única vía fluida que existe hoy es el WebRTC de la vista web. La sonda de GStreamer de Linux dice que el sistema
 * PODRÍA codificar VP8, pero la app aún no tiene un emisor nativo que lo haga: un «sí» de la sonda no enciende nada,
 * y el registro lo tiene que decir así (nunca «fluido» sin vídeo).
 */

export interface SondaFluida {
    gstreamer: boolean;
    vp8Webrtc: boolean;
}

export type MotivoMalla =
    /** Hay WebRTC, pero quien manda no entregó la oferta a tiempo. */
    | "sin-oferta"
    /** Sin WebRTC en la vista web y sin sonda (macOS o app anterior). */
    | "sin-webrtc-webview"
    /** El sistema puede (la sonda dice sí), pero la app no tiene emisor de vídeo GStreamer. */
    | "sin-emisor-gstreamer"
    | "sin-elementos-vp8"
    /** La sonda dijo no, o aún no había terminado. */
    | "sonda-sin-gstreamer";

/** `control_capacidades().pantalla.{gstreamer,vp8_webrtc}`; null si el aparato no los manda. */
export function leerSonda(cap: unknown): SondaFluida | null {
    const p = cap && typeof cap === "object" ? (cap as { pantalla?: unknown }).pantalla : undefined;
    if (!p || typeof p !== "object") return null;
    const { gstreamer, vp8_webrtc } = p as { gstreamer?: unknown; vp8_webrtc?: unknown };
    if (typeof gstreamer !== "boolean" || typeof vp8_webrtc !== "boolean") return null;
    return { gstreamer, vp8Webrtc: vp8_webrtc };
}

/** null = va fluido (sin respaldo). `sinOferta`: pasó el plazo sin que llegara la oferta de vídeo. */
export function motivoMalla(hayWebRtc: boolean, sonda: SondaFluida | null, sinOferta: boolean): MotivoMalla | null {
    if (hayWebRtc) return sinOferta ? "sin-oferta" : null;
    if (!sonda) return "sin-webrtc-webview";
    if (!sonda.gstreamer) return "sonda-sin-gstreamer";
    return sonda.vp8Webrtc ? "sin-emisor-gstreamer" : "sin-elementos-vp8";
}
