/**
 * VID1130F · la decisión de modo de pantalla entre computadoras. Módulo PURO (sin red, sin
 * disco, sin reloj): la sonda de GStreamer dice si el aparato puede mandar vídeo fluido; si
 * dice que sí, ese es el modo por defecto y el de pedir cuadros queda solo como respaldo,
 * dejando escrito el motivo exacto de cada caída.
 */

export type ModoPantalla = "fluido" | "cuadros";
export type ModoPedido = "auto" | "fluido" | "cuadros";

/** Lo que la sonda nativa de WebRTC/GStreamer sabe de este aparato. */
export interface SondaFluida {
    /** La sonda corrió de verdad: `false` = no se puede acusar a nadie. */
    sabido: boolean;
    /** `gst-inspect-1.0 --version` contesta: hay GStreamer en el sistema. */
    gstreamer: boolean;
    /** Están todos los elementos de la captura fluida (ximagesrc, vp8enc, rtpvp8pay, webrtcbin, nice). */
    vp8Webrtc: boolean;
}

export const SONDA_DESCONOCIDA: SondaFluida = { sabido: false, gstreamer: false, vp8Webrtc: false };

/** Lee `webrtc_linux_estado` (nativo) como sonda. Fuera de Linux o sin dato, desconocida. */
export function sondaDeWebrtcLinux(x: unknown): SondaFluida {
    if (!x || typeof x !== "object" || (x as { linux?: unknown }).linux !== true) return SONDA_DESCONOCIDA;
    const r = x as { sabido?: unknown; faltan?: unknown };
    const sabido = r.sabido === true;
    const faltan = Array.isArray(r.faltan) ? r.faltan.filter((f): f is string => typeof f === "string") : [];
    return { sabido, gstreamer: sabido, vp8Webrtc: sabido && faltan.length === 0 };
}

/** Lee la sonda ya publicada en `control_capacidades().pantalla` (Linux). Sin `sonda: "lista"`, desconocida. */
export function sondaDeCapacidades(cap: unknown): SondaFluida {
    const p = cap && typeof cap === "object" ? (cap as { pantalla?: unknown }).pantalla : undefined;
    if (!p || typeof p !== "object") return SONDA_DESCONOCIDA;
    const r = p as { sonda?: unknown; gstreamer?: unknown; vp8_webrtc?: unknown };
    if (r.sonda !== "lista" || typeof r.gstreamer !== "boolean" || typeof r.vp8_webrtc !== "boolean") return SONDA_DESCONOCIDA;
    return { sabido: true, gstreamer: r.gstreamer, vp8Webrtc: r.vp8_webrtc };
}

export interface DecisionModoPantalla {
    modo: ModoPantalla;
    /** Motivo exacto y corto para el registro (nunca se inventa «ok» sin sonda). */
    motivo: string;
    /** `true` solo cuando el modo se cae al respaldo por sí solo (no porque la persona lo pidió). */
    respaldo: boolean;
}

/** ¿La sonda (o el propio navegador) pueden con el vídeo fluido? */
function fluidoPosible(sonda: SondaFluida | null | undefined, hayWebRtc: boolean): boolean {
    return !!sonda && sonda.sabido && sonda.vp8Webrtc ? true : hayWebRtc;
}

/**
 * Decide el modo. La sonda manda: con ella en verde se usa el fluido aunque el WebView no
 * exponga `RTCPeerConnection`; sin sonda se usa el WebRTC del navegador. Solo se cae a pedir
 * cuadros cuando no hay ninguna vía fluida o la persona la pidió explícitamente.
 */
export function decidirModoPantalla(e: {
    sonda?: SondaFluida | null;
    hayWebRtc: boolean;
    pedido?: ModoPedido;
    /** Solo para el motivo: `linux` hace explícito que la sonda es la del aparato. */
    sistemaOperativo?: string;
}): DecisionModoPantalla {
    const pedido = e.pedido ?? "auto";
    if (pedido === "cuadros") return { modo: "cuadros", motivo: "pedido-cuadros", respaldo: false };
    const posible = fluidoPosible(e.sonda, e.hayWebRtc);
    if (pedido === "fluido" && !posible) return { modo: "cuadros", motivo: "pedido-fluido-sin-soporte", respaldo: false };
    if (posible) {
        const porSonda = !!e.sonda && e.sonda.sabido && e.sonda.vp8Webrtc;
        return { modo: "fluido", motivo: porSonda ? "sonda-vp8-si" : "navegador-webrtc", respaldo: false };
    }
    const motivo = !e.sonda || !e.sonda.sabido ? "sonda-sin-datos" : e.sonda.gstreamer ? "sonda-sin-vp8" : "sonda-dice-no";
    return { modo: "cuadros", motivo, respaldo: true };
}

/** Tiempo máximo esperando una oferta fluida cuando la sonda decía que se podía: si no llega, se cae al respaldo. */
export const GRACIA_FLUIDA_SONDA_MS = 1_500;
/** Tiempo de siempre antes de exigir la malla en Linux (la oferta puede tardar en una red cargada). */
export const GRACIA_MALLA_MS = 30_000;

/** Gracia antes de dar el fluido por fallido: corta si salió de la sonda, la de siempre si no. */
export function graciaParaRespaldo(decision: DecisionModoPantalla, so: string): number {
    return decision.modo === "fluido" && decision.motivo === "sonda-vp8-si" && so === "linux" ? GRACIA_FLUIDA_SONDA_MS : GRACIA_MALLA_MS;
}

/** Una línea para el registro con el modo, su motivo y la vía que lo sostiene (nunca datos de la persona). */
export function lineaModoPantalla(p: {
    decision: DecisionModoPantalla;
    sistemaOperativo: string;
    sonda?: SondaFluida | null;
    hayWebRtc: boolean;
}): string {
    const s = p.sonda;
    const sonda = !s || !s.sabido ? "sin-dato" : s.vp8Webrtc ? "vp8-si" : s.gstreamer ? "gst-sin-vp8" : "gst-no";
    const so = /^[a-z]{3,12}$/.test(p.sistemaOperativo) ? p.sistemaOperativo : "desconocido";
    return `control-pantalla modo=${p.decision.modo} motivo=${p.decision.motivo} so=${so} sonda=${sonda} navegador-webrtc=${p.hayWebRtc ? "si" : "no"} respaldo=${p.decision.respaldo ? "si" : "no"}`;
}
