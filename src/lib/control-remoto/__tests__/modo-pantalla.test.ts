import { describe, it, expect } from "vitest";
import {
    decidirModoPantalla,
    sondaDeCapacidades,
    primerCuadroMaximoPara,
} from "../modo-pantalla";

describe("CTL1130F · modo-pantalla", () => {
    it("si la sonda GStreamer dice que es usable, elige modo fluido", () => {
        const sonda = { gstreamer: true, vp8_webrtc: true, linux: true };
        const resultado = decidirModoPantalla(sonda, "linux");
        expect(resultado.modo).toBe("fluido");
        expect(resultado.primerCuadroMaxMs).toBe(2000);
        expect(resultado.entregarCuadroNuevo).toBe(false);
    });

    it("si la sonda falla, cae a modo malla", () => {
        const sonda = { gstreamer: false, vp8_webrtc: false, linux: true };
        const resultado = decidirModoPantalla(sonda, "linux");
        expect(resultado.modo).toBe("malla");
        expect(resultado.entregarCuadroNuevo).toBe(true);
    });

    it("en Linux sin sonda fluida, primer cuadro máximo es 5s", () => {
        const sonda = { gstreamer: false, vp8_webrtc: false, linux: true };
        const resultado = decidirModoPantalla(sonda, "linux");
        expect(resultado.primerCuadroMaxMs).toBe(5000);
    });

    it("en macOS sin sonda fluida, primer cuadro máximo es 2s", () => {
        const sonda = { gstreamer: false, vp8_webrtc: false, linux: false };
        const resultado = decidirModoPantalla(sonda, "macos");
        expect(resultado.modo).toBe("malla");
        expect(resultado.primerCuadroMaxMs).toBe(2000);
    });

    it("la conversión de capacidades nativas funciona correctamente", () => {
        const caps = { gstreamer: true, vp8_webrtc: false };
        const sonda = sondaDeCapacidades(caps);
        expect(sonda.gstreamer).toBe(true);
        expect(sonda.vp8_webrtc).toBe(false);
    });

    it("primerCuadroMaximoPara devuelve 5s para Linux sin fluida", () => {
        expect(primerCuadroMaximoPara(true)).toBe(5000);
    });

    it("primerCuadroMaximoPara devuelve 2s para otros casos", () => {
        expect(primerCuadroMaximoPara(false)).toBe(2000);
    });
});