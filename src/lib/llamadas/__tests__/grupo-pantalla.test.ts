/**
 * NEN1222K · Compartir pantalla en una llamada de grupo sin servidor (GR-09).
 * El motor es el de verdad; son falsos los medios, el canal y WebRTC (cada par guarda la pista que envía).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Carril } from "@/lib/llamadas/carriles";
import type { ConexionCanal } from "@/lib/llamadas/senalizacion";
import type { MetaPresencia, SenalLlamada } from "@/lib/llamadas/tipos";

class Pista {
    enabled = true;
    muted = false;
    readyState = "live";
    onended: (() => void) | null = null;
    constructor(readonly kind: "audio" | "video", readonly label: string) {}
    stop() { this.readyState = "ended"; }
    getSettings() { return {}; }
}
class Flujo {
    constructor(private pistas: Pista[] = []) {}
    getTracks() { return this.pistas; }
    getAudioTracks() { return this.pistas.filter((p) => p.kind === "audio"); }
    getVideoTracks() { return this.pistas.filter((p) => p.kind === "video"); }
    addTrack(p: Pista) { if (!this.pistas.includes(p)) this.pistas.push(p); }
    removeTrack(p: Pista) { this.pistas = this.pistas.filter((x) => x !== p); }
}

const h = vi.hoisted(() => ({ pantallas: [] as unknown[], alElegir: null as null | (() => Promise<void>) }));
vi.mock("@/lib/llamadas/identidad", () => ({ clavePestana: (b: string) => b }));
vi.mock("@/lib/llamadas/senalizacion", () => ({ abrirCanalLlamada: () => null }));
vi.mock("@/lib/llamadas/medios", () => ({
    obtenerPantalla: async () => {
        await h.alElegir?.();
        const pista = new Pista("video", "pantalla");
        h.pantallas.push(pista);
        return { pista, error: null };
    },
    listarDispositivos: async () => ({ microfonos: [], camaras: [], altavoces: [] }),
    pararStream: () => undefined,
}));

import { decidirPantallaGrupo, salaGrupoMalla } from "@/lib/llamadas/grupo-malla";
import { MotorLlamada } from "@/lib/llamadas/motor";
import { AdaptadorMotor } from "@/lib/llamadas/superficie/adaptador-motor";
import { ENTORNO_ESCRITORIO } from "@/lib/llamadas/superficie/__tests__/motor-falso";

/** `video()`: lo que esta conexión envía ahora por cada emisor de vídeo (solo debe haber uno). */
class PCFalsa {
    signalingState = "stable";
    iceConnectionState = "new";
    emisores: Array<{ track: Pista | null; replaceTrack: (p: Pista | null) => Promise<void> }> = [];
    kinds: string[] = [];
    addTrack(p: Pista) {
        const emisor = { track: p as Pista | null, replaceTrack: async (n: Pista | null) => { emisor.track = n; } };
        this.emisores.push(emisor);
        this.kinds.push(p.kind);
        return emisor;
    }
    video() { return this.emisores.filter((_, i) => this.kinds[i] === "video").map((e) => e.track?.label ?? null); }
    getTransceivers() { return []; }
    async setLocalDescription() { /* sin efecto */ }
    async setRemoteDescription() { /* sin efecto */ }
    async addIceCandidate() { /* sin efecto */ }
    async getStats() { return new Map(); }
    restartIce() { /* sin efecto */ }
    close() { /* sin efecto */ }
}

/** Canal en memoria: reparte la presencia y las señales entre todos los que entran. */
class Sala {
    private gente = new Map<string, { meta: MetaPresencia | null; p: (l: MetaPresencia[]) => void; s: (s: SenalLlamada) => void }>();
    entrar(clave: string): ConexionCanal {
        const yo = { meta: null as MetaPresencia | null, p: (_: MetaPresencia[]) => undefined as void, s: (_: SenalLlamada) => undefined as void };
        this.gente.set(clave, yo);
        const poner = (m: MetaPresencia | null) => {
            yo.meta = m;
            const lista = Array.from(this.gente.values()).flatMap((g) => (g.meta ? [g.meta] : []));
            this.gente.forEach((g) => queueMicrotask(() => g.p(lista)));
        };
        return {
            sesionId: "s", tema: "sala", clave: () => clave, suscrito: () => true, estado: () => "dentro", presencia: () => [],
            onPresencia: (cb) => { yo.p = cb; return () => { yo.p = () => undefined; }; },
            onSenal: (cb) => { yo.s = cb; return () => { yo.s = () => undefined; }; },
            onSuscrito: () => () => undefined, onEstado: () => () => undefined,
            enviar: (s) => this.gente.forEach((g) => g !== yo && queueMicrotask(() => g.s(s))),
            publicar: poner, retirar: () => poner(null), soltar: () => undefined,
        };
    }
}

const NOMBRES: Record<string, string> = { a: "Ana", b: "Bea", c: "Carlos", d: "Dana", e: "Eva" };
const SALA = salaGrupoMalla("h", "x");
const tic = async () => { for (let i = 0; i < 10; i += 1) await new Promise((r) => setTimeout(r, 0)); };
let sala: Sala;
let motores: MotorLlamada[] = [];

/** Entra alguien; devuelve su motor y las conexiones que abrió él. */
async function entrar(id: string, camara = false) {
    const m = new MotorLlamada({ sesionId: SALA, yo: { base: id, uid: id, nombre: NOMBRES[id], avatar: null, invitado: false }, tema: null, iceServers: [], colgarAlQuedarSolo: false, canalesDirectos: () => [sala.entrar(id)] });
    motores.push(m);
    const stream = new Flujo([new Pista("audio", "micro"), ...(camara ? [new Pista("video", "camara")] : [])]);
    await m.prepararMedios({ audio: true, video: camara, stream: stream as unknown as MediaStream });
    m.entrar();
    await tic();
    return m;
}
/** Lo que Ana envía de vídeo a cada uno de los demás. */
const enviaAna = () => Array.from((motores[0] as unknown as { pares: Map<string, { pc: PCFalsa }> }).pares.values()).map((p) => p.pc.video());

beforeEach(() => {
    vi.stubGlobal("RTCPeerConnection", PCFalsa);
    vi.stubGlobal("MediaStream", Flujo);
    motores = [];
    h.pantallas = [];
    h.alElegir = null;
    sala = new Sala();
});
afterEach(() => {
    motores.forEach((m) => m.colgar());
    vi.unstubAllGlobals();
});

describe("la pantalla con varios pares", () => {
    it("sustituye la cámara en los tres pares y al parar vuelve la cámara", async () => {
        const ana = await entrar("a", true);
        for (const id of ["b", "c", "d"]) await entrar(id);
        expect(enviaAna()).toEqual([["camara"], ["camara"], ["camara"]]);
        expect(await ana.alternarPantalla()).toBeNull();
        expect(enviaAna()).toEqual([["pantalla"], ["pantalla"], ["pantalla"]]);
        await ana.alternarPantalla();
        expect(enviaAna()).toEqual([["camara"], ["camara"], ["camara"]]);
        expect((h.pantallas[0] as Pista).readyState).toBe("ended");
    });

    it("quien entra después la recibe; si se para desde el sistema y no había cámara, no se envía nada", async () => {
        const ana = await entrar("a");
        await entrar("b");
        await ana.alternarPantalla();
        await entrar("c");
        const dana = await entrar("d");
        expect(enviaAna()).toEqual([["pantalla"], ["pantalla"], ["pantalla"]]);
        expect(dana.estado().participantes.find((p) => p.id === "a")?.pantalla).toBe(true);
        (h.pantallas[0] as Pista).onended?.();
        await tic();
        expect(enviaAna()).toEqual([[null], [null], [null]]);
        expect(dana.estado().participantes.find((p) => p.id === "a")?.pantalla).toBe(false);
    });
});

describe("la regla se aplica en la llamada", () => {
    /** Lo que dice el botón «Compartir pantalla» (undefined: activo), con la llamada ya en curso. */
    const boton = (m: MotorLlamada) => {
        const estado = m.estado.bind(m);
        const espia = vi.spyOn(m, "estado").mockImplementation(() => ({ ...estado(), fase: "en-curso" }));
        const ad = new AdaptadorMotor(m, { titulo: "Grupo", unoAUno: false, entorno: () => ENTORNO_ESCRITORIO });
        const motivos = ad.vista().motivos;
        ad.destruir();
        espia.mockRestore();
        return motivos?.pantalla;
    };

    it("si otra persona comparte, el botón lo dice con su nombre y el motor no abre el selector", async () => {
        const ana = await entrar("a");
        const bea = await entrar("b");
        await entrar("c");
        expect(boton(bea)).toBeUndefined();
        await ana.alternarPantalla();
        await tic();
        expect(boton(bea)).toContain("Ana ya comparte su pantalla");
        expect(await bea.alternarPantalla()).toContain("Ana ya comparte su pantalla");
        expect(bea.estado().pantalla).toBe(false);
        expect(h.pantallas).toHaveLength(1);
    });

    it("si otra persona empieza mientras se elige la ventana, no se comparte y la pista se suelta", async () => {
        const ana = await entrar("a");
        const bea = await entrar("b");
        h.alElegir = async () => {
            h.alElegir = null;
            await ana.alternarPantalla();
            await tic();
        };
        expect(await bea.alternarPantalla()).toContain("Ana ya comparte su pantalla");
        expect(bea.estado().pantalla).toBe(false);
        expect(h.pantallas.map((p) => (p as Pista).readyState).sort()).toEqual(["ended", "live"]);
    });

    it("con cinco aparatos el botón y el motor explican que va solo con voz", async () => {
        const ana = await entrar("a");
        for (const id of ["b", "c", "d", "e"]) await entrar(id);
        expect(boton(ana)).toMatch(/Sois 5 aparatos.*solo con voz/);
        expect(await ana.alternarPantalla()).toMatch(/Sois 5 aparatos.*solo con voz/);
        expect(h.pantallas).toHaveLength(0);
    });
});

describe("quién puede compartir (decidirPantallaGrupo)", () => {
    it("uno a la vez: a los demás se les dice su nombre, y al parar ya pueden", async () => {
        const ana = await entrar("a");
        const bea = await entrar("b");
        await entrar("c");
        expect(decidirPantallaGrupo(SALA, bea.estado())).toEqual({ ok: true });
        await ana.alternarPantalla();
        await tic();
        expect(decidirPantallaGrupo(SALA, bea.estado())).toEqual({ ok: false, motivo: expect.stringContaining("Ana ya comparte su pantalla") });
        expect(decidirPantallaGrupo(SALA, ana.estado())).toEqual({ ok: true });
        await ana.alternarPantalla();
        await tic();
        expect(decidirPantallaGrupo(SALA, bea.estado())).toEqual({ ok: true });
    });

    it("con cinco aparatos la llamada es solo de voz y se explica; quien ya comparte siempre puede parar", async () => {
        const ana = await entrar("a");
        for (const id of ["b", "c", "d"]) await entrar(id);
        expect(decidirPantallaGrupo(SALA, ana.estado())).toEqual({ ok: true });
        await entrar("e");
        expect(decidirPantallaGrupo(SALA, ana.estado())).toEqual({ ok: false, motivo: expect.stringMatching(/Sois 5 aparatos.*más de 4.*solo con voz/) });
        expect(decidirPantallaGrupo(SALA, { ...ana.estado(), pantalla: true })).toEqual({ ok: true });
    });

    it("con la voz de alguien por Bluetooth no se comparte y se dice con quién", async () => {
        const ana = await entrar("a");
        await entrar("b");
        const con = (voz: Carril | null, datos: Carril | null) =>
            decidirPantallaGrupo(SALA, { ...ana.estado(), carriles: [{ parId: "b", voz, datos, video: null, pantalla: null, senal: null, forzados: {}, texto: "", director: true }] });
        expect(con("ble-gatt", "ble-gatt")).toEqual({ ok: false, motivo: expect.stringMatching(/Bea.*Bluetooth.*solo con voz/) });
        expect(con(null, "ble-gatt").ok).toBe(false);
        expect(con("webrtc", "ble-gatt")).toEqual({ ok: true });
    });

    it("una llamada con servidor no cambia", async () => {
        const ana = await entrar("a");
        for (const id of ["b", "c", "d", "e"]) await entrar(id);
        expect(decidirPantallaGrupo("sesion-del-servidor", ana.estado())).toEqual({ ok: true });
    });
});
