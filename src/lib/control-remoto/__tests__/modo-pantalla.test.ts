/**
 * Tests for modo-pantalla.ts - pure logic for screen mode decision.
 */
import { describe, it, expect } from "vitest";
import {
    decidirModo,
    registrarFallback,
    crearArgsCuadroMalla,
    verificarPrimerCuadro,
    type DecisionModo,
    type SondaGstreamer,
    type CausaFallback,
} from "../modo-pantalla";

describe("VID1130F · decidirModo", () => {
    const sondaCompleta: SondaGstreamer = { gstreamer: true, vp8_webrtc: true, x11: true };
    const sondaSinGstreamer: SondaGstreamer = { gstreamer: false, vp8_webrtc: false, x11: true };
    const sondaSinVp8: SondaGstreamer = { gstreamer: true, vp8_webrtc: false, x11: true };
    const sondaSinX11: SondaGstreamer = { gstreamer: true, vp8_webrtc: true, x11: false };

    it("sin RTCPeerConnection → malla con motivo sin-webrtc-navegador", () => {
        const r = decidirModo(false, sondaCompleta);
        expect(r.modo).toBe("malla");
        expect(r.motivo).toBe("sin-webrtc-navegador");
        expect(r.detalle).toContain("RTCPeerConnection");
    });

    it("sonda null → malla con motivo desconocida", () => {
        const r = decidirModo(true, null);
        expect(r.modo).toBe("malla");
        expect(r.motivo).toBe("desconocida");
        expect(r.detalle).toContain("Sonda");
    });

    it("sin X11 → malla con motivo sin-x11", () => {
        const r = decidirModo(true, sondaSinX11);
        expect(r.modo).toBe("malla");
        expect(r.motivo).toBe("sin-x11");
        expect(r.detalle).toContain("X11");
    });

    it("sin GStreamer → malla con motivo sin-gstreamer", () => {
        const r = decidirModo(true, sondaSinGstreamer);
        expect(r.modo).toBe("malla");
        expect(r.motivo).toBe("sin-gstreamer");
        expect(r.detalle).toContain("GStreamer");
    });

    it("sin VP8 WebRTC → malla con motivo sin-vp8-webrtc", () => {
        const r = decidirModo(true, sondaSinVp8);
        expect(r.modo).toBe("malla");
        expect(r.motivo).toBe("sin-vp8-webrtc");
        expect(r.detalle).toContain("VP8");
    });

    it("todo disponible → fluido por defecto", () => {
        const r = decidirModo(true, sondaCompleta);
        expect(r.modo).toBe("fluido");
        expect(r.motivo).toBeUndefined();
        expect(r.detalle).toContain("fluida por defecto");
    });

    it("el orden de prioridad es correcto: PeerConnection > X11 > GStreamer > VP8", () => {
        // PeerConnection faltante gana sobre todo
        expect(decidirModo(false, { gstreamer: false, vp8_webrtc: false, x11: false }).motivo).toBe("sin-webrtc-navegador");
        // X11 faltante gana sobre GStreamer/VP8
        expect(decidirModo(true, { gstreamer: true, vp8_webrtc: true, x11: false }).motivo).toBe("sin-x11");
        // GStreamer faltante gana sobre VP8
        expect(decidirModo(true, { gstreamer: false, vp8_webrtc: true, x11: true }).motivo).toBe("sin-gstreamer");
        // VP8 faltante es el último
        expect(decidirModo(true, { gstreamer: true, vp8_webrtc: false, x11: true }).motivo).toBe("sin-vp8-webrtc");
    });
});

describe("VID1130F · registrarFallback", () => {
    it("genera mensaje con causa y detalle opcional", () => {
        const msg = registrarFallback("negociacion-fallida", "timeout 15s");
        expect(msg).toContain("fallback a malla por negociacion-fallida");
        expect(msg).toContain("timeout 15s");
    });

    it("genera mensaje sin detalle adicional", () => {
        const msg = registrarFallback("ice-fallido");
        expect(msg).toBe("Pantalla por cuadros: fallback a malla por ice-fallido");
    });

    it("todas las causas conocidas producen mensaje válido", () => {
        const causas: CausaFallback[] = [
            "sin-webrtc-navegador",
            "sin-gstreamer",
            "sin-vp8-webrtc",
            "sin-x11",
            "negociacion-fallida",
            "ice-fallido",
            "sin-oferta",
            "conexion-perdida",
            "desconocida",
        ];
        for (const c of causas) {
            const msg = registrarFallback(c);
            expect(msg).toContain("fallback a malla por");
            expect(msg).toContain(c);
        }
    });
});

describe("VID1130F · crearArgsCuadroMalla", () => {
    it("crea args con todos los campos", () => {
        const args = crearArgsCuadroMalla(10, 0, 2, 4096, 15);
        expect(args).toEqual({ desde: 10, pide: 0, nivel: 2, maxParte: 4096, num: 15 });
    });

    it("crea args sin num (para parte 0)", () => {
        const args = crearArgsCuadroMalla(10, 0, 2, 4096);
        expect(args).toEqual({ desde: 10, pide: 0, nivel: 2, maxParte: 4096 });
        expect(args.num).toBeUndefined();
    });
});

describe("VID1130F · verificarPrimerCuadro", () => {
    it("cuadro llegó a tiempo → ok", () => {
        const r = verificarPrimerCuadro(true, 500);
        expect(r.ok).toBe(true);
        expect(r.tiempoMs).toBe(500);
    });

    it("cuadro NO llegó y pasó 2s → fallo con mensaje diagnóstico", () => {
        const r = verificarPrimerCuadro(false, 2500);
        expect(r.ok).toBe(false);
        expect(r.tiempoMs).toBe(2500);
        expect(r.mensaje).toContain("2000 ms");
        expect(r.mensaje).toContain("2500 ms");
        expect(r.mensaje).toContain("negociación ICE");
    });

    it("cuadro NO llegó pero no pasó 2s → ok (todavía dentro del plazo)", () => {
        const r = verificarPrimerCuadro(false, 1000);
        expect(r.ok).toBe(true);
        expect(r.tiempoMs).toBe(1000);
        expect(r.mensaje).toBeUndefined();
    });

    it("límite exacto 2000 ms → fallo", () => {
        const r = verificarPrimerCuadro(false, 2000);
        expect(r.ok).toBe(false);
    });

    it("límite 1999 ms → ok", () => {
        const r = verificarPrimerCuadro(false, 1999);
        expect(r.ok).toBe(true);
    });
});

describe("VID1130F · tipos exportados", () => {
    it("DecisionModo tiene forma correcta para fluido", () => {
        const d: DecisionModo = { modo: "fluido", detalle: "ok" };
        expect(d.modo).toBe("fluido");
        expect(d.motivo).toBeUndefined();
    });

    it("DecisionModo tiene forma correcta para malla", () => {
        const d: DecisionModo = { modo: "malla", motivo: "sin-gstreamer", detalle: "falta" };
        expect(d.modo).toBe("malla");
        expect(d.motivo).toBe("sin-gstreamer");
    });

    it("SondaGstreamer acepta valores booleanos", () => {
        const s: SondaGstreamer = { gstreamer: true, vp8_webrtc: false, x11: true };
        expect(s.gstreamer).toBe(true);
        expect(s.vp8_webrtc).toBe(false);
        expect(s.x11).toBe(true);
    });
});