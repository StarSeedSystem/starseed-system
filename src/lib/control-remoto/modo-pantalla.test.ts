import { describe, it, expect } from "vitest";
import { leerSonda, motivoMalla } from "./modo-pantalla";

describe("modo-pantalla", () => {
    it("should prefer fluido when webRtc is available", () => {
        expect(motivoMalla(true, null, false)).toBeNull();
    });

    it("should return sin-oferta when webRtc is true but no offer", () => {
        expect(motivoMalla(true, null, true)).toBe("sin-oferta");
    });

    it("should fallback to respaldo when webRtc is false", () => {
        // Based on current logic: !hayWebRtc && !sonda -> "sin-webrtc-webview"
        expect(motivoMalla(false, null, false)).toBe("sin-webrtc-webview");
    });

    it("should use fluido when sonda confirms both gstreamer and vp8Webrtc", () => {
        const sondaSi = { gstreamer: true, vp8Webrtc: true };
        // La sonda confirma que GStreamer/VP8 WebRTC está disponible → modo fluido
        expect(motivoMalla(false, sondaSi, false)).toBeNull();

        const sondaNo = { gstreamer: false, vp8Webrtc: false };
        expect(motivoMalla(false, sondaNo, false)).toBe("sonda-sin-gstreamer");
    });
});
