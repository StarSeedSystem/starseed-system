import { describe, it, expect } from "vitest";
import { leerSonda, motivoMalla, decidirModo } from "./modo-pantalla";

describe("modo-pantalla", () => {
    describe("leerSonda", () => {
        it("returns null when cap is null or missing pantalla", () => {
            expect(leerSonda(null)).toBeNull();
            expect(leerSonda({})).toBeNull();
            expect(leerSonda({ pantalla: null })).toBeNull();
        });

        it("returns null when gstreamer or vp8_webrtc are not booleans", () => {
            expect(leerSonda({ pantalla: { gstreamer: "si", vp8_webrtc: true } })).toBeNull();
            expect(leerSonda({ pantalla: { gstreamer: true, vp8_webrtc: "si" } })).toBeNull();
            expect(leerSonda({ pantalla: { gstreamer: true } })).toBeNull();
        });

        it("returns parsed sonda when both fields are booleans", () => {
            expect(leerSonda({ pantalla: { gstreamer: true, vp8_webrtc: true } })).toEqual({ gstreamer: true, vp8Webrtc: true });
            expect(leerSonda({ pantalla: { gstreamer: false, vp8_webrtc: false } })).toEqual({ gstreamer: false, vp8Webrtc: false });
        });
    });

    describe("decidirModo", () => {
        it("prefers fluido when webRtc is available and no sinOferta", () => {
            const r = decidirModo(true, null, false);
            expect(r.fluido).toBe(true);
            expect(r.motivo).toBeNull();
        });

        it("returns sin-oferta when webRtc true but sinOferta", () => {
            const r = decidirModo(true, null, true);
            expect(r.fluido).toBe(false);
            expect(r.motivo).toBe("sin-oferta");
        });

        it("returns sin-webrtc-webview when no webRtc and no sonda", () => {
            const r = decidirModo(false, null, false);
            expect(r.fluido).toBe(false);
            expect(r.motivo).toBe("sin-webrtc-webview");
        });

        it("returns sonda-sin-gstreamer when sonda says neither feature available", () => {
            const sonda = { gstreamer: false, vp8Webrtc: false };
            const r = decidirModo(false, sonda, false);
            expect(r.fluido).toBe(false);
            expect(r.motivo).toBe("sonda-sin-gstreamer");
        });

        it("returns sin-elementos-vp8 when sonda has only one feature", () => {
            expect(decidirModo(false, { gstreamer: true, vp8Webrtc: false }, false)).toEqual({ fluido: false, motivo: "sin-elementos-vp8" });
            expect(decidirModo(false, { gstreamer: false, vp8Webrtc: true }, false)).toEqual({ fluido: false, motivo: "sin-elementos-vp8" });
        });

        it("returns sin-emisor-gstreamer when sonda has both features but no webrtc", () => {
            const sonda = { gstreamer: true, vp8Webrtc: true };
            const r = decidirModo(false, sonda, false);
            expect(r.fluido).toBe(false);
            expect(r.motivo).toBe("sin-emisor-gstreamer");
        });
    });

    describe("motivoMalla", () => {
        it("should prefer fluido when webRtc is available", () => {
            expect(motivoMalla(true, null, false)).toBeNull();
        });

        it("should return sin-oferta when webRtc is true but no offer", () => {
            expect(motivoMalla(true, null, true)).toBe("sin-oferta");
        });

        it("should fallback to respaldo when webRtc is false and no sonda", () => {
            expect(motivoMalla(false, null, false)).toBe("sin-webrtc-webview");
        });

        it("should return sin-emisor-gstreamer when sonda has both features but no webrtc", () => {
            const sondaSi = { gstreamer: true, vp8Webrtc: true };
            expect(motivoMalla(false, sondaSi, false)).toBe("sin-emisor-gstreamer");
        });

        it("should return sonda-sin-gstreamer when sonda says neither", () => {
            const sondaNo = { gstreamer: false, vp8Webrtc: false };
            expect(motivoMalla(false, sondaNo, false)).toBe("sonda-sin-gstreamer");
        });

        it("should return sin-elementos-vp8 when sonda has only one feature", () => {
            expect(motivoMalla(false, { gstreamer: true, vp8Webrtc: false }, false)).toBe("sin-elementos-vp8");
            expect(motivoMalla(false, { gstreamer: false, vp8Webrtc: true }, false)).toBe("sin-elementos-vp8");
        });
    });
});
