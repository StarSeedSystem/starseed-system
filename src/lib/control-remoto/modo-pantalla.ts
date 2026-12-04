/**
 * VID1130F · modo de pantalla: decisión pura entre fluido (WebRTC) y respaldo (cuadro a cuadro).
 *
 * La sonda nativa (`webrtc_linux_estado`) dice si el vídeo fluido SE PUEDE (`gstreamer=si vp8_webrtc=si`).
 * Si la sonda dice que sí, el modo por defecto DEBE ser fluido; el de pedir cuadros solo es respaldo
 * cuando el fluido falla, dejando escrito el motivo exacto del fallo.
 *
 * Módulo PURO (sin red, sin disco, sin `node:*`).
 */

import type { CapacidadesNativas } from "./nativo";
import { faltaWebrtcLinux, type EstadoWebrtcLinux } from "./webrtc-linux";
import { partirCuadro } from "./cuadro-malla";

export type ModoPantalla = "fluido" | "respaldado";

export interface DecisionModo {
    modo: ModoPantalla;
    /** Por qué se eligió este modo (código corto para el registro). */
    razon: string;
    /** Si es respaldado, el motivo concreto del fallo del modo fluido. */
    motivoRespaldo?: string;
    /** La sonda nativa cruda (para diagnóstico). */
    sonda?: EstadoWebrtcLinux | null;
}

/** Umbral: si el primer cuadro tarda más de esto en red local, algo falla. */
export const PRIMER_CUADRO_MAX_MS = 2_000;

/**
 * Decide el modo de pantalla a partir de la sonda nativa y el SO.
 * - Linux: usa el resultado de `webrtc_linux_estado` (GStreamer + webrtcbin).
 * - macOS/Windows/Android: WebRTC del navegador (`RTCPeerConnection`).
 * - Si la sonda dice que SÍ hay WebRTC utilizable → "fluido".
 * - Si la sonda dice que NO → "respaldado" con motivo.
 */
export function decidirModoPantalla(o: {
    /** SO del aparato CONTROLADO (donde se captura la pantalla). */
    sistemaOperativo: "linux" | "macos" | "windows" | "android" | "desconocido";
    /** Resultado de `webrtc_linux_estado` (null si no es Linux o no se consultó). */
    sondaLinux: EstadoWebrtcLinux | null;
    /** `typeof RTCPeerConnection === "function"` en el aparato controlado. */
    hayPeerConnection: boolean;
}): DecisionModo {
    const { sistemaOperativo, sondaLinux, hayPeerConnection } = o;

    if (sistemaOperativo === "linux") {
        // En Linux la sonda nativa es la autoridad: GStreamer + webrtcbin.
        const usable = sondaLinux?.sabido === true && sondaLinux.faltan.length === 0;
        if (usable) {
            return {
                modo: "fluido",
                razon: "sonda-linux-ok",
                sonda: sondaLinux,
            };
        }
        const faltan = sondaLinux?.sabido ? sondaLinux.faltan.join(",") : "sin-sonda";
        return {
            modo: "respaldado",
            razon: "sonda-linux-falta",
            motivoRespaldo: `Linux sin WebRTC utilizable (faltan: ${faltan})`,
            sonda: sondaLinux,
        };
    }

    // macOS, Windows, Android: WebRTC del navegador.
    if (hayPeerConnection) {
        return {
            modo: "fluido",
            razon: "peerconnection-ok",
            sonda: null,
        };
    }

    return {
        modo: "respaldado",
        razon: "sin-peerconnection",
        motivoRespaldo: "RTCPeerConnection no disponible en este navegador",
        sonda: null,
    };
}

/**
 * Registra la decisión de modo en formato clave=valor para enlaces.log.
 */
export function lineaDecisionModo(d: DecisionModo, extra: Record<string, string | number> = {}): string {
    const base = `control-pantalla modo=${d.modo === "fluido" ? "fluido" : "respaldado"} razon=${d.razon}${d.motivoRespaldo ? ` motivo=${d.motivoRespaldo}` : ""}`;
    const extras = Object.entries(extra).map(([k, v]) => `${k}=${v}`).join(" ");
    return extras ? `${base} ${extras}` : base;
}

/**
 * Resultado de un intento de modo fluido.
 */
export interface IntentoFluido {
    /** Si el modo fluido funcionó. */
    ok: boolean;
    /** Si falló, el motivo (código corto). */
    motivo?: string;
    /** ms que tardó el primer cuadro (null si no llegó). */
    primerCuadroMs?: number | null;
}

/**
 * Decide si hay que caer al respaldo tras un intento de fluido.
 * - Si el fluido funcionó → no.
 * - Si falló y el motivo es de conexión/negociación → sí, con ese motivo.
 * - Si el primer cuadro tardó más de `PRIMER_CUADRO_MAX_MS` → sí, con motivo "primer-cuadro-lento".
 */
export function debeCaerARespaldo(intento: IntentoFluido): { caer: boolean; motivo?: string } {
    if (intento.ok) return { caer: false };
    if (intento.motivo) return { caer: true, motivo: intento.motivo };
    if (intento.primerCuadroMs !== null && intento.primerCuadroMs > PRIMER_CUADRO_MAX_MS) {
        return { caer: true, motivo: "primer-cuadro-lento" };
    }
    return { caer: false };
}

/**
 * En modo respaldo (cuadro a cuadro): la respuesta a `pantalla-cuadro` ya trae
 * el cuadro NUEVO si el anterior cambió, evitando la vuelta perdida por
 * "cuadro-cambiado".
 *
 * Este tipo modela la respuesta mejorada: en lugar de rechazar con
 * "cuadro-cambiado", incluye el último cuadro disponible.
 */
export interface RespuestaCuadroRespaldo {
    /** true si hay cuadro nuevo (o el último disponible). */
    nuevo: boolean;
    /** Número del cuadro devuelto. */
    numero: number;
    /** Ancho del cuadro. */
    ancho: number;
    /** Alto del cuadro. */
    alto: number;
    /** Parte 0 del cuadro (base64) si `nuevo=true`. */
    parte0?: { i: number; n: number; total: number; datos: string };
    /** Si `nuevo=false` y `motivo="grande"`, el cuadro no cabe. */
    motivo?: "grande" | "sin-cuadro";
}

/**
 * Construye la respuesta de respaldo: si el cuadro pedido ya no es el último,
 * devuelve el último disponible en lugar de rechazar con "cuadro-cambiado".
 */
export function construirRespuestaRespaldo(o: {
    /** Último cuadro disponible (número, JPEG, ancho, alto). */
    ultimo: { numero: number; jpeg: Uint8Array; ancho: number; alto: number } | null;
    /** Qué pide el controlador: `desde` (último visto) y `pide` (parte). */
    pide: { desde: number; pide: number; num?: number };
    /** Tamaño máximo de parte (bytes binarios). */
    maxParte: number;
}): RespuestaCuadroRespaldo {
    const { ultimo, pide, maxParte } = o;

    if (!ultimo || ultimo.numero <= pide.desde) {
        return { nuevo: false, numero: ultimo?.numero ?? 0, ancho: 0, alto: 0, motivo: "sin-cuadro" };
    }

    const partes = partirCuadro(ultimo.jpeg, ultimo.numero, maxParte);

    // Si pide la parte 0 y el cuadro cambió, NO rechazamos: damos el nuevo.
    if (pide.pide === 0) {
        return {
            nuevo: true,
            numero: ultimo.numero,
            ancho: ultimo.ancho,
            alto: ultimo.alto,
            parte0: partes[0],
        };
    }

    // Parte > 0: el controlador ya tiene la parte 0 de este cuadro.
    // Si `num` no casa, es que el controlador tiene un cuadro viejo:
    // le damos la parte del cuadro ACTUAL (el último).
    if (pide.num !== undefined && pide.num !== ultimo.numero) {
        if (pide.pide < partes.length) {
            return {
                nuevo: true,
                numero: ultimo.numero,
                ancho: ultimo.ancho,
                alto: ultimo.alto,
                parte0: partes[pide.pide],
            };
        }
    }

    // Caso normal: el cuadro coincide.
    if (pide.pide < partes.length) {
        return {
            nuevo: true,
            numero: ultimo.numero,
            ancho: ultimo.ancho,
            alto: ultimo.alto,
            parte0: partes[pide.pide],
        };
    }

    return { nuevo: false, numero: ultimo.numero, ancho: ultimo.ancho, alto: ultimo.alto, motivo: "sin-cuadro" };
}
