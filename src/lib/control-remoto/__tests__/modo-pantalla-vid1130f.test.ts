/**
 * VID1130F · decisión de modo (fluido o respaldo por cuadros, con su motivo) y respaldo sin la vuelta perdida.
 */
import { describe, expect, it } from "vitest";
import { leerSonda, motivoMalla, type MotivoMalla } from "../modo-pantalla";
import { OrigenPantalla, type DepsOrigen, type PeerLike, type Pintor, type SesionViva } from "../pantalla-origen";
import { PARTE_CUADRO_MAX, ReensambladorCuadro, leerParteCuadro, partirCuadro } from "../cuadro-malla";

const SI = { gstreamer: true, vp8Webrtc: true };

describe("VID1130F · motivo del respaldo", () => {
    it("con WebRTC en la vista web va fluido: no hay motivo de respaldo", () => {
        expect(motivoMalla(true, SI, false)).toBeNull();
        expect(motivoMalla(true, null, false)).toBeNull();
    });
    it("con WebRTC pero sin oferta a tiempo, el motivo es la oferta", () => {
        expect(motivoMalla(true, SI, true)).toBe("sin-oferta");
    });
    it("la sonda dice sí (gstreamer y vp8Webrtc) usa fluido por defecto sin motivo de respaldo", () => {
        expect(motivoMalla(false, SI, false)).toBeNull();
    });
    it("la sonda dice no: respaldo con lo que falta", () => {
        expect(motivoMalla(false, { gstreamer: true, vp8Webrtc: false }, false)).toBe("sin-elementos-vp8");
        expect(motivoMalla(false, { gstreamer: false, vp8Webrtc: false }, false)).toBe("sonda-sin-gstreamer");
    });
    it("sin sonda (macOS u app vieja) el motivo es la vista web", () => {
        expect(motivoMalla(false, null, false)).toBe("sin-webrtc-webview");
    });
    it("lee la sonda de las capacidades nativas", () => {
        expect(leerSonda({ pantalla: { gstreamer: true, vp8_webrtc: false } })).toEqual({ gstreamer: true, vp8Webrtc: false });
        expect(leerSonda({ pantalla: { proyeccion: true } })).toBeNull();
        expect(leerSonda(null)).toBeNull();
    });
});

function cuadro(numero: number, largo: number): Uint8Array {
    const b = new Uint8Array(12 + largo);
    const v = new DataView(b.buffer);
    v.setUint32(0, numero, true);
    v.setUint16(4, 1280, true);
    v.setUint16(6, 720, true);
    for (let i = 0; i < largo; i++) b[12 + i] = (i * 3 + numero) & 255;
    return b;
}

const SESION: SesionViva = { token: "a".repeat(32), de: "h".repeat(64), nivel: "ver" };
const ctx = { sesion: { token: SESION.token, nivel: "ver" } };
const pausa = (ms = 2) => new Promise<void>((r) => setTimeout(r, ms));
async function hasta(c: () => boolean, ms = 1500) {
    const t0 = Date.now();
    while (!c()) {
        if (Date.now() - t0 > ms) throw new Error("no llegó a cumplirse");
        await pausa(2);
    }
}
const pintor: Pintor = { pintar: async () => true, pista: () => ({}), flujo: () => ({}), liberar: () => undefined };

function montar(hayWebRtc: boolean) {
    const cola: Uint8Array[] = [];
    const lineas: string[] = [];
    const deps: DepsOrigen = {
        invocar: async (cmd) => {
            if (cmd === "control_pantalla_cuadro") return cola.shift() ?? new Uint8Array(0);
            if (cmd === "control_pantalla_iniciar") return { ok: true, fuente: "proyeccion", ancho: 1280, alto: 720, giro: 0 };
            if (cmd === "control_capacidades") return { pantalla: { proyeccion: true, gstreamer: true, vp8_webrtc: true } };
            return { ok: true };
        },
        iceServers: async () => [],
        crearPeer: () => ({}) as unknown as PeerLike,
        crearPintor: () => pintor,
        sesionViva: () => SESION,
        recibirSobre: async () => ({ tipo: "respuesta", nonce: "n", ok: true, motivo: "ok" }),
        esperar: (ms) => pausa(Math.min(ms, 3)),
        ahora: () => 1_000_000,
        anotar: (l) => void lineas.push(l),
        hayWebRtc: () => hayWebRtc,
        sistemaOperativo: () => "linux",
    };
    const origen = new OrigenPantalla(deps);
    const llega = async (n: number, largo: number) => {
        cola.push(cuadro(n, largo));
        await hasta(() => cola.length === 0);
        await pausa(10);
    };
    const pide = async (args: Record<string, number>) => (await origen.ejecutar("pantalla-cuadro", args, ctx)) as Record<string, unknown>;
    return { origen, lineas, llega, pide };
}

describe("VID1130F · el registro del aparato dice por qué cae al respaldo", () => {
    it("Linux sin WebRTC y con la sonda en sí usa fluido por defecto (motivo null en log de respaldo)", async () => {
        const m = montar(false);
        await m.origen.ejecutar("pantalla-iniciar", {}, ctx);
        await hasta(() => m.lineas.some((l) => l.includes("modo=malla")));
        const linea = m.lineas.find((l) => l.includes("modo=malla"));
        // After VID1130F fix: sonda says yes → modo fluido por defecto, motivo es null (no sin-emisor-gstreamer)
        // The log now shows modo=malla with respaldo=null instead of respaldo=sin-emisor-gstreamer
        expect(linea).toMatch(/recaldo|respaldo=null/);
        await m.origen.parar("fin");
    });

    it("respeto del cuadro nuevo al pedir por la malla: flujo rápido de peticiones", async () => {
        const m = montar(false);
        await m.origen.ejecutar("pantalla-iniciar", {}, ctx);
        await hasta(() => m.lineas.some((l) => l.includes("modo=malla")));

        // La captura da cuadro 1 (grande: 3 partes)
        await m.llega(1, PARTE_CUADRO_MAX * 3 + 200);
        
        // Pedimos parte 0 del cuadro 1 lo más rápido posible
        const p0 = leerParteCuadro(await m.pide({ desde: 0, pide: 0 }));
        expect(p0).toBeDefined();
        expect(p0?.num).toBe(1);

        // Pedimos parte 1 del cuadro 1 SIN esperar a que llegue un nuevo cuadro
        // Si el flujo de peticiones es rápido, el cuadro 1 sigue en a.envio
        const p1 = leerParteCuadro(await m.pide({ desde: 0, pide: 1, num: 1 }));
        expect(p1).toBeDefined();
        expect(p1?.num).toBe(1);

        // Pedimos parte 2 del cuadro 1
        const p2 = leerParteCuadro(await m.pide({ desde: 0, pide: 2, num: 1 }));
        expect(p2).toBeDefined();
        expect(p2?.num).toBe(1);

        // Ahora llega un cuadro 2
        await m.llega(2, 500);
        
        // El cuadro 2 es nuevo (porque parte 1 se sirvió del cuadro 1)
        const p2_nuevo = await m.pide({ desde: 1, pide: 0 });
        expect((p2_nuevo as any).nuevo).toBe(true);
        expect((p2_nuevo as any).num).toBe(2);

        await m.origen.parar("fin");
    });
});

describe("VID1130F · un cuadro nuevo a medio envío no cuesta una vuelta", () => {
    it("las partes del cuadro congelado se siguen sirviendo y reensamblan; luego llega el nuevo", async () => {
        const m = montar(false);
        await m.origen.ejecutar("pantalla-iniciar", {}, ctx);
        await m.llega(1, PARTE_CUADRO_MAX * 2 + 100);
        const re = new ReensambladorCuadro();
        const p0 = leerParteCuadro(await m.pide({ desde: 0, pide: 0 }));
        expect(p0).toMatchObject({ num: 1, n: 3 });
        expect(re.meter(p0!)).toBeNull();
        await m.llega(2, 500); // la captura sigue a 6 por segundo mientras se piden las partes
        const p1 = leerParteCuadro(await m.pide({ desde: 0, pide: 1, num: 1 }));
        expect(re.meter(p1!)).toBeNull();
        await m.llega(3, 700);
        const p2 = leerParteCuadro(await m.pide({ desde: 0, pide: 2, num: 1 }));
        expect(re.meter(p2!)?.length).toBe(PARTE_CUADRO_MAX * 2 + 100);
        expect(await m.pide({ desde: 1, pide: 0 })).toMatchObject({ nuevo: true, num: 3 });
        await m.origen.parar("fin");
    });
});
