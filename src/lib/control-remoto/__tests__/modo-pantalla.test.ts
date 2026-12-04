import { describe, it, expect } from "vitest";
import {
    decidirModoPantalla,
    lineaDecisionModo,
    debeCaerARespaldo,
    PRIMER_CUADRO_MAX_MS,
    construirRespuestaRespaldo,
    type DecisionModo,
    type IntentoFluido,
    type RespuestaCuadroRespaldo,
} from "../modo-pantalla";

describe("VID1130F · modo-pantalla · decisión de modo", () => {
    describe("decidirModoPantalla", () => {
        it("Linux con sonda OK → fluido", () => {
            const r = decidirModoPantalla({
                sistemaOperativo: "linux",
                sondaLinux: { linux: true, sabido: true, faltan: [] },
                hayPeerConnection: false,
            });
            expect(r.modo).toBe("fluido");
            expect(r.razon).toBe("sonda-linux-ok");
            expect(r.motivoRespaldo).toBeUndefined();
        });

        it("Linux con sonda que faltan elementos → respaldado con motivo", () => {
            const r = decidirModoPantalla({
                sistemaOperativo: "linux",
                sondaLinux: { linux: true, sabido: true, faltan: ["nice", "webrtcbin"] },
                hayPeerConnection: false,
            });
            expect(r.modo).toBe("respaldado");
            expect(r.razon).toBe("sonda-linux-falta");
            expect(r.motivoRespaldo).toContain("nice");
            expect(r.motivoRespaldo).toContain("webrtcbin");
        });

        it("Linux sin sonda (sabido=false) → respaldado", () => {
            const r = decidirModoPantalla({
                sistemaOperativo: "linux",
                sondaLinux: { linux: true, sabido: false, faltan: [] },
                hayPeerConnection: false,
            });
            expect(r.modo).toBe("respaldado");
            expect(r.razon).toBe("sonda-linux-falta");
            expect(r.motivoRespaldo).toContain("sin-sonda");
        });

        it("Linux con sonda null → respaldado", () => {
            const r = decidirModoPantalla({
                sistemaOperativo: "linux",
                sondaLinux: null,
                hayPeerConnection: false,
            });
            expect(r.modo).toBe("respaldado");
            expect(r.razon).toBe("sonda-linux-falta");
        });

        it("macOS con PeerConnection → fluido", () => {
            const r = decidirModoPantalla({
                sistemaOperativo: "macos",
                sondaLinux: null,
                hayPeerConnection: true,
            });
            expect(r.modo).toBe("fluido");
            expect(r.razon).toBe("peerconnection-ok");
        });

        it("Windows con PeerConnection → fluido", () => {
            const r = decidirModoPantalla({
                sistemaOperativo: "windows",
                sondaLinux: null,
                hayPeerConnection: true,
            });
            expect(r.modo).toBe("fluido");
        });

        it("Android con PeerConnection → fluido", () => {
            const r = decidirModoPantalla({
                sistemaOperativo: "android",
                sondaLinux: null,
                hayPeerConnection: true,
            });
            expect(r.modo).toBe("fluido");
        });

        it("macOS SIN PeerConnection → respaldado", () => {
            const r = decidirModoPantalla({
                sistemaOperativo: "macos",
                sondaLinux: null,
                hayPeerConnection: false,
            });
            expect(r.modo).toBe("respaldado");
            expect(r.razon).toBe("sin-peerconnection");
            expect(r.motivoRespaldo).toBe("RTCPeerConnection no disponible en este navegador");
        });

        it("desconocido SIN PeerConnection → respaldado", () => {
            const r = decidirModoPantalla({
                sistemaOperativo: "desconocido",
                sondaLinux: null,
                hayPeerConnection: false,
            });
            expect(r.modo).toBe("respaldado");
        });
    });

    describe("lineaDecisionModo", () => {
        it("formato clave=valor para fluido", () => {
            const d: DecisionModo = { modo: "fluido", razon: "sonda-linux-ok", sonda: { linux: true, sabido: true, faltan: [] } };
            const l = lineaDecisionModo(d, { "gracia-ms": 30000, "vigencia-ms": 8000 });
            expect(l).toContain("modo=fluido");
            expect(l).toContain("razon=sonda-linux-ok");
            expect(l).toContain("gracia-ms=30000");
            expect(l).toContain("vigencia-ms=8000");
        });

        it("formato clave=valor para respaldado con motivo", () => {
            const d: DecisionModo = { modo: "respaldado", razon: "sonda-linux-falta", motivoRespaldo: "faltan: nice,webrtcbin", sonda: { linux: true, sabido: true, faltan: ["nice", "webrtcbin"] } };
            const l = lineaDecisionModo(d);
            expect(l).toContain("modo=respaldado");
            expect(l).toContain("razon=sonda-linux-falta");
            expect(l).toContain("motivo=faltan: nice,webrtcbin");
        });
    });

    describe("debeCaerARespaldo", () => {
        it("fluido OK → no cae", () => {
            const intento: IntentoFluido = { ok: true };
            expect(debeCaerARespaldo(intento).caer).toBe(false);
        });

        it("fluido falló con motivo → cae con ese motivo", () => {
            const intento: IntentoFluido = { ok: false, motivo: "ice-fallido" };
            const r = debeCaerARespaldo(intento);
            expect(r.caer).toBe(true);
            expect(r.motivo).toBe("ice-fallido");
        });

        it("primer cuadro > 2s → cae con motivo primer-cuadro-lento", () => {
            const intento: IntentoFluido = { ok: false, primerCuadroMs: 2500 };
            const r = debeCaerARespaldo(intento);
            expect(r.caer).toBe(true);
            expect(r.motivo).toBe("primer-cuadro-lento");
        });

        it("primer cuadro = 2s exactos → NO cae (límite inclusivo)", () => {
            const intento: IntentoFluido = { ok: false, primerCuadroMs: PRIMER_CUADRO_MAX_MS };
            expect(debeCaerARespaldo(intento).caer).toBe(false);
        });

        it("primer cuadro < 2s → NO cae", () => {
            const intento: IntentoFluido = { ok: false, primerCuadroMs: 1500 };
            expect(debeCaerARespaldo(intento).caer).toBe(false);
        });

        it("sin primer cuadro y sin motivo → NO cae", () => {
            const intento: IntentoFluido = { ok: false };
            expect(debeCaerARespaldo(intento).caer).toBe(false);
        });
    });

    describe("construirRespuestaRespaldo · sin vuelta perdida por cuadro-cambiado", () => {
        // JPEG de 20000 bytes → con maxParte=9000 da 3 partes (0, 1, 2)
        const ULTIMO = {
            numero: 42,
            jpeg: new Uint8Array(20000).fill(0xFF),
            ancho: 640,
            alto: 360,
        };

        it("pide parte 0 de cuadro nuevo → devuelve el cuadro nuevo (no rechaza)", () => {
            const r = construirRespuestaRespaldo({
                ultimo: ULTIMO,
                pide: { desde: 40, pide: 0 },
                maxParte: 9000,
            });
            expect(r.nuevo).toBe(true);
            expect(r.numero).toBe(42);
            expect(r.parte0).toBeDefined();
            expect(r.parte0?.num).toBe(42);
            expect(r.motivo).toBeUndefined();
        });

        it("pide parte 0 y no hay cuadro nuevo → nuevo=false", () => {
            const r = construirRespuestaRespaldo({
                ultimo: { ...ULTIMO, numero: 40 },
                pide: { desde: 40, pide: 0 },
                maxParte: 9000,
            });
            expect(r.nuevo).toBe(false);
            expect(r.motivo).toBe("sin-cuadro");
        });

        it("pide parte 1 con num distinto (controlador tiene cuadro viejo) → devuelve parte del cuadro ACTUAL", () => {
            const r = construirRespuestaRespaldo({
                ultimo: ULTIMO,
                pide: { desde: 40, pide: 1, num: 40 },
                maxParte: 9000,
            });
            expect(r.nuevo).toBe(true);
            expect(r.numero).toBe(42);
            expect(r.parte0).toBeDefined();
        });

        it("pide parte 1 con num que coincide → devuelve esa parte", () => {
            const r = construirRespuestaRespaldo({
                ultimo: ULTIMO,
                pide: { desde: 40, pide: 1, num: 42 },
                maxParte: 9000,
            });
            expect(r.nuevo).toBe(true);
            expect(r.numero).toBe(42);
            expect(r.parte0).toBeDefined();
        });

        it("pide parte fuera de rango → nuevo=false", () => {
            const r = construirRespuestaRespaldo({
                ultimo: ULTIMO,
                pide: { desde: 40, pide: 999, num: 42 },
                maxParte: 9000,
            });
            expect(r.nuevo).toBe(false);
        });

        it("ultimo es null → nuevo=false sin-cuadro", () => {
            const r = construirRespuestaRespaldo({
                ultimo: null,
                pide: { desde: 0, pide: 0 },
                maxParte: 9000,
            });
            expect(r.nuevo).toBe(false);
            expect(r.motivo).toBe("sin-cuadro");
        });
    });
});
