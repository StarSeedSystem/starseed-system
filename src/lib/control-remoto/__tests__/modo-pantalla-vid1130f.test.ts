/**
 * VID1130F · decisión de modo (fluido o respaldo por cuadros, con su motivo).
 * 
 * La sonda (gstreamer, vp8_webrtc) indica si el sistema PUEDE usar un segundo
 * camino fluido por GStreamer/VP8 WebRTC. Cuando ambos son true, el modo
 * por defecto debe ser fluido, con el de pedir cuadros solo como respaldo.
 */
import { describe, expect, it } from "vitest";
import { leerSonda, motivoMalla, type MotivoMalla } from "../modo-pantalla";

const SI = { gstreamer: true, vp8Webrtc: true };

describe("VID1130F · decisión de modo por la sonda", () => {
    it("con WebRTC en la vista web va fluido: no hay motivo de respaldo", () => {
        expect(motivoMalla(true, SI, false)).toBeNull();
        expect(motivoMalla(true, null, false)).toBeNull();
    });

    it("con WebRTC pero sin oferta a tiempo, el motivo es la oferta", () => {
        expect(motivoMalla(true, SI, true)).toBe("sin-oferta");
    });

    it("la sonda dice sí: modo fluido (no hay motivo de respaldo)", () => {
        // Cuando la sonda confirma GStreamer y VP8 WebRTC, se usa modo fluido
        expect(motivoMalla(false, SI, false)).toBeNull();
        expect(motivoMalla(true, SI, false)).toBeNull();
    });

    it("la sonda dice no: respaldo con lo que falta", () => {
        expect(motivoMalla(false, { gstreamer: true, vp8Webrtc: false }, false)).toBe("sin-elementos-vp8");
        expect(motivoMalla(false, { gstreamer: false, vp8Webrtc: false }, false)).toBe("sonda-sin-gstreamer");
    });

    it("sin sonda (macOS u app vieja) el motivo es la vista web", () => {
        expect(motivoMalla(false, null, false)).toBe("sin-webrtc-webview");
        expect(motivoMalla(false, null, true)).toBe("sin-webrtc-webview");
    });

    it("lee la sonda de las capacidades nativas", () => {
        expect(leerSonda({ pantalla: { gstreamer: true, vp8_webrtc: false } })).toEqual({ gstreamer: true, vp8Webrtc: false });
        expect(leerSonda({ pantalla: { proyeccion: true } })).toBeNull();
        expect(leerSonda(null)).toBeNull();
    });
});

describe("VID1130F · decidirModo devuelve el modo correcto", () => {
    it("webrtc disponible → fluido sin motivos", () => {
        expect(motivoMalla(true, { gstreamer: true, vp8Webrtc: true }, false)).toBeNull();
        expect(motivoMalla(true, null, false)).toBeNull();
    });

    it("sonda confirma fluido → fluido sin motivos", () => {
        expect(motivoMalla(false, { gstreamer: true, vp8Webrtc: true }, false)).toBeNull();
    });

    it("solo gstreamer disponible → respaldo con 'sin-elementos-vp8'", () => {
        expect(motivoMalla(false, { gstreamer: true, vp8Webrtc: false }, false)).toBe("sin-elementos-vp8");
    });

    it("ningún elemento disponible → respaldo con 'sonda-sin-gstreamer'", () => {
        expect(motivoMalla(false, { gstreamer: false, vp8Webrtc: false }, false)).toBe("sonda-sin-gstreamer");
    });

    it("sin sonda → respaldo con 'sin-webrtc-webview'", () => {
        expect(motivoMalla(false, null, false)).toBe("sin-webrtc-webview");
    });

    it("sonda parcial (solo vp8) → respaldo con 'sin-elementos-vp8'", () => {
        expect(motivoMalla(false, { gstreamer: false, vp8Webrtc: true }, false)).toBe("sin-elementos-vp8");
    });
});