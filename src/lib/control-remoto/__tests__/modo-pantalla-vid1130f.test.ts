/**
 * VID1130F · la sonda manda: con GStreamer/VP8 en verde el modo es el fluido aunque el WebView no
 * exponga RTCPeerConnection; el respaldo de pedir cuadros deja su motivo y ya no pierde una vuelta
 * por «cuadro-cambiado». Todo puro: entrada → salida, sin red, sin disco.
 */

import { describe, expect, it } from "vitest";
import {
    GRACIA_FLUIDA_SONDA_MS,
    GRACIA_MALLA_MS,
    SONDA_DESCONOCIDA,
    decidirModoPantalla,
    graciaParaRespaldo,
    lineaModoPantalla,
    sondaDeCapacidades,
    sondaDeWebrtcLinux,
    type SondaFluida,
} from "../modo-pantalla";
import { partirCuadro, parteDeCuadro, type EnvioCuadro } from "../cuadro-malla";

const VERDE: SondaFluida = { sabido: true, gstreamer: true, vp8Webrtc: true };
const GStreamerSinVp8: SondaFluida = { sabido: true, gstreamer: true, vp8Webrtc: false };
const SinGStreamer: SondaFluida = { sabido: true, gstreamer: false, vp8Webrtc: false };

describe("VID1130F · lectura de la sonda", () => {
    it("Linux con todos los elementos: el fluido se puede; con uno que falta, no", () => {
        expect(sondaDeWebrtcLinux({ linux: true, sabido: true, faltan: [] })).toEqual(VERDE);
        expect(sondaDeWebrtcLinux({ linux: true, sabido: true, faltan: ["webrtcbin"] })).toEqual(GStreamerSinVp8);
    });

    it("sin dato o fuera de Linux no se acusa a nadie", () => {
        expect(sondaDeWebrtcLinux(null)).toEqual(SONDA_DESCONOCIDA);
        expect(sondaDeWebrtcLinux({ linux: false, sabido: true, faltan: [] })).toEqual(SONDA_DESCONOCIDA);
        expect(sondaDeWebrtcLinux({ linux: true, sabido: false, faltan: [] })).toEqual(SONDA_DESCONOCIDA);
    });

    it("la sonda ya publicada en las capacidades se lee igual; «midiendo» es desconocida", () => {
        expect(sondaDeCapacidades({ pantalla: { sonda: "lista", gstreamer: true, vp8_webrtc: true } })).toEqual(VERDE);
        expect(sondaDeCapacidades({ pantalla: { sonda: "midiendo", gstreamer: false, vp8_webrtc: false } })).toEqual(SONDA_DESCONOCIDA);
        expect(sondaDeCapacidades({ pantalla: { accesibilidad: true } })).toEqual(SONDA_DESCONOCIDA);
        expect(sondaDeCapacidades(null)).toEqual(SONDA_DESCONOCIDA);
    });
});

describe("VID1130F · decisión de modo: la sonda manda", () => {
    it("sonda en verde → fluido aunque el WebView no tenga RTCPeerConnection (caso Maggabox)", () => {
        expect(decidirModoPantalla({ sonda: VERDE, hayWebRtc: false, sistemaOperativo: "linux" })).toEqual({
            modo: "fluido",
            motivo: "sonda-vp8-si",
            respaldo: false,
        });
    });

    it("sonda sin VP8 o sin GStreamer → respaldo a cuadros, con el motivo exacto", () => {
        expect(decidirModoPantalla({ sonda: GStreamerSinVp8, hayWebRtc: false }).motivo).toBe("sonda-sin-vp8");
        expect(decidirModoPantalla({ sonda: SinGStreamer, hayWebRtc: false })).toEqual({
            modo: "cuadros",
            motivo: "sonda-dice-no",
            respaldo: true,
        });
    });

    it("sin sonda, el WebRTC del navegador basta; sin nada, cuadros con motivo", () => {
        expect(decidirModoPantalla({ sonda: null, hayWebRtc: true, sistemaOperativo: "macos" })).toEqual({
            modo: "fluido",
            motivo: "navegador-webrtc",
            respaldo: false,
        });
        expect(decidirModoPantalla({ sonda: null, hayWebRtc: false, sistemaOperativo: "macos" })).toEqual({
            modo: "cuadros",
            motivo: "sonda-sin-datos",
            respaldo: true,
        });
    });

    it("lo que pide la persona se respeta y no se marca como respaldo", () => {
        expect(decidirModoPantalla({ sonda: VERDE, hayWebRtc: true, pedido: "cuadros" }).motivo).toBe("pedido-cuadros");
        expect(decidirModoPantalla({ sonda: SinGStreamer, hayWebRtc: false, pedido: "fluido" }).motivo).toBe("pedido-fluido-sin-soporte");
        expect(decidirModoPantalla({ sonda: VERDE, hayWebRtc: true, pedido: "cuadros" }).respaldo).toBe(false);
    });

    it("la gracia es corta cuando la sonda prometió el fluido y larga si no", () => {
        const sonda = decidirModoPantalla({ sonda: VERDE, hayWebRtc: false, sistemaOperativo: "linux" });
        const navegador = decidirModoPantalla({ sonda: null, hayWebRtc: true, sistemaOperativo: "macos" });
        expect(graciaParaRespaldo(sonda, "linux")).toBe(GRACIA_FLUIDA_SONDA_MS);
        expect(graciaParaRespaldo(navegador, "linux")).toBe(GRACIA_MALLA_MS);
        expect(GRACIA_FLUIDA_SONDA_MS).toBeLessThan(2_000);
    });

    it("la línea del registro lleva modo, motivo y lo que sostiene la decisión", () => {
        const decision = decidirModoPantalla({ sonda: VERDE, hayWebRtc: false, sistemaOperativo: "linux" });
        const l = lineaModoPantalla({ decision, sistemaOperativo: "linux", sonda: VERDE, hayWebRtc: false });
        for (const trozo of ["modo=fluido", "motivo=sonda-vp8-si", "so=linux", "sonda=vp8-si", "navegador-webrtc=no", "respaldo=no"]) {
            expect(l).toContain(trozo);
        }
    });
});

describe("VID1130F · el respaldo no pierde la vuelta por cuadro-cambiado", () => {
    const envio: EnvioCuadro = { num: 7, partes: partirCuadro(new Uint8Array(20_000), 7), ancho: 1280, alto: 720 };

    it("una parte del cuadro congelado se entrega aunque ya haya llegado el 8", () => {
        expect(envio.partes.length).toBeGreaterThan(1);
        expect(parteDeCuadro(envio, 7, 0, 8)).toEqual(envio.partes[0]);
        expect(parteDeCuadro(envio, 7, 1, 8)).toEqual(envio.partes[1]);
    });

    it("pedir otro número o una parte que no existe no inventa datos", () => {
        expect(parteDeCuadro(envio, 8, 0, 8)).toBeNull();
        expect(parteDeCuadro(envio, 7, 99, 8)).toBeNull();
        expect(parteDeCuadro(null, 7, 0, 8)).toBeNull();
    });
});
