/** CTL1223A · canal sin reenvíos para los movimientos, espera del vídeo y vigía del vídeo congelado. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PantallaDestino, type CanalDestinoLike, type DepsDestino, type EntradaControl, type PeerDestinoLike } from "../pantalla-destino";
import { OrigenPantalla, type CanalLike, type DepsOrigen, type PeerLike } from "../pantalla-origen";
import type { RespuestaOrden } from "../orden";
import { trocear } from "../senal-partes";
import { ASIENTO_MIN_MS, asentar, esMovimiento, esperaAsiento } from "../entrada-rapida";
import { objetivoBuferMs, ponerBufer } from "../bufer-video";
import { CONGELADO_MS, ContadorPintados, MAX_REENGANCHES, VigiaVideo } from "../vigia-video";

type Gesto = Extract<EntradaControl, { tipo: "gesto" }>;
const gesto = (x: number, sigue = true, id = 0): Gesto => ({ tipo: "gesto", dedos: [{ id, puntos: [[x, 0.5, 5]] }], sigue });
const TOKEN = "a".repeat(32);

class Canal implements CanalDestinoLike {
    readyState = "open";
    onopen: (() => void) | null = null;
    onmessage: CanalDestinoLike["onmessage"] = null;
    onclose: (() => void) | null = null;
    enviados: { nonce: string; nombre: string; args: { dedos?: Gesto["dedos"]; sigue?: boolean } }[] = [];
    constructor(readonly nombre: string, readonly init: unknown) {}
    send(d: string) { this.enviados.push(JSON.parse(d)); }
    close() { this.readyState = "closed"; }
    contesta(nonce: string, motivo = "ok") { this.onmessage?.({ data: JSON.stringify({ tipo: "respuesta", nonce, ok: motivo === "ok", motivo }) }); }
    acusaTodo() { for (const e of this.enviados) this.contesta(e.nonce); }
}

describe("quien manda", () => {
    let canales: Canal[];
    let receptor: { jitterBufferTarget: number | null };
    let rtt: number;
    let destino: PantallaDestino;
    let peer: PeerDestinoLike;
    let n: number;

    async function abrir(admite: boolean) {
        const resp = await trocear("v=0\r\nrespuesta", "respuesta", "negociacion1");
        const ok = (resultado?: unknown): RespuestaOrden => ({ tipo: "respuesta", nonce: "x", ok: true, motivo: "ok", resultado });
        peer = {
            localDescription: null, connectionState: "new", onicecandidate: null, ontrack: null, onconnectionstatechange: null,
            addTransceiver: () => ({}),
            createDataChannel: (nombre, init) => { const c = new Canal(nombre, init); canales.push(c); return c; },
            createOffer: async () => ({ type: "offer", sdp: "v=0\r\noferta" }),
            setLocalDescription: async () => undefined,
            setRemoteDescription: async () => undefined,
            getStats: async () => ({ forEach: (cb) => cb({ type: "candidate-pair", nominated: true, currentRoundTripTime: rtt / 1000 }) }),
            close: () => undefined,
        };
        const deps: DepsDestino = {
            mandar: async (nombre, args) => {
                if (nombre === "abrir-sesion") return ok({ sesion: TOKEN, nivel: "controlar" });
                if (nombre === "pantalla-iniciar") return ok({ ok: true, ancho: 800, alto: 600, ...(admite ? { canal_movimiento: true } : {}), capacidades: { entrada: { gestos: true, max_dedos: 10, teclas: ["atras"], texto: true } } });
                if (nombre === "pantalla-senal") return typeof args.pide === "number" ? ok({ ...resp[args.pide], neg: args.neg, i: args.pide }) : ok({ lista: true, n: resp.length, total: 20, sha: "0".repeat(16) });
                return ok({});
            },
            firmar: async (nombre, args) => { const nonce = `n${++n}`; return { sobre: { nonce, nombre, args }, nonce }; },
            iceServers: async () => [],
            crearPeer: () => peer,
            flujoDe: () => ({}) as MediaStream,
            ahora: () => Date.now(),
        };
        destino = new PantallaDestino("neurona-1", deps);
        await destino.iniciar();
        peer.ontrack!({ track: {}, receiver: receptor });
        peer.connectionState = "connected";
        peer.onconnectionstatechange!();
    }
    const mandar = async (e: EntradaControl) => { destino.enviar(e); await vi.advanceTimersByTimeAsync(20); };

    beforeEach(() => {
        vi.useFakeTimers();
        canales = [];
        receptor = { jitterBufferTarget: null };
        rtt = 5;
        n = 0;
    });
    afterEach(async () => {
        await destino.cerrar("fin", false);
        vi.useRealTimers();
    });

    it("con un aparato anterior hay un solo canal y todo sigue por él", async () => {
        await abrir(false);
        expect(canales.map((c) => c.nombre)).toEqual(["entrada"]);
        await mandar(gesto(0.1));
        canales[0].acusaTodo();
        await mandar(gesto(0.2));
        expect(canales[0].enviados).toHaveLength(2);
    });

    it("apoyar y levantar van por el fiable; lo de en medio, por el que no reenvía", async () => {
        await abrir(true);
        const [fiable, rapido] = canales;
        expect(rapido.init).toEqual({ ordered: false, maxRetransmits: 0 });
        await mandar(gesto(0.1));
        fiable.acusaTodo();
        await mandar(gesto(0.2));
        await mandar(gesto(0.3));
        await mandar(gesto(0.4, false));
        expect(rapido.enviados.map((e) => e.args.dedos![0].puntos[0][0])).toEqual([0.2, 0.3]);
        expect(fiable.enviados.map((e) => [e.args.dedos![0].puntos[0][0], e.args.sigue])).toEqual([[0.1, true], [0.4, false]]);
    });

    it("un movimiento no adelanta a una orden fiable que aún no tiene acuse", async () => {
        await abrir(true);
        const [fiable, rapido] = canales;
        await mandar(gesto(0.1));
        await mandar(gesto(0.2)); // «apoyar» sigue sin acuse
        expect(rapido.enviados).toHaveLength(0);
        fiable.contesta(fiable.enviados[0].nonce); // basta el de «apoyar»: los movimientos fiables no retienen
        await mandar(gesto(0.3));
        expect(rapido.enviados).toHaveLength(1);
        await mandar({ tipo: "tecla", cual: "atras" });
        await mandar(gesto(0.4));
        expect(rapido.enviados).toHaveLength(1);
    });

    it("si se pierde el último movimiento, su posición se asienta por el fiable; con acuse no se repite", async () => {
        await abrir(true);
        const [fiable, rapido] = canales;
        await mandar(gesto(0.1));
        fiable.acusaTodo();
        await mandar(gesto(0.7));
        await vi.advanceTimersByTimeAsync(ASIENTO_MIN_MS + 40);
        expect(fiable.enviados.at(-1)!.args).toEqual({ dedos: [{ id: 0, puntos: [[0.7, 0.5, 0]] }], sigue: true });
        fiable.acusaTodo();
        const antes = fiable.enviados.length;
        await mandar(gesto(0.8));
        rapido.acusaTodo();
        await vi.advanceTimersByTimeAsync(600);
        expect(fiable.enviados).toHaveLength(antes);
    });

    it("tras levantar el dedo no se asienta nada (volvería a apoyarlo)", async () => {
        await abrir(true);
        const [fiable] = canales;
        await mandar(gesto(0.1));
        fiable.acusaTodo();
        await mandar(gesto(0.2));
        await mandar(gesto(0.2, false));
        await vi.advanceTimersByTimeAsync(1000);
        expect(fiable.enviados).toHaveLength(2);
    });

    it.each(["repetida", "firma"])("un movimiento rechazado por viejo (%s) no se repite; «apoyar» sí, y por el fiable", async (motivo) => {
        await abrir(true);
        const [fiable, rapido] = canales;
        await mandar(gesto(0.1));
        fiable.contesta(fiable.enviados[0].nonce, "repetida");
        await vi.advanceTimersByTimeAsync(20);
        expect(fiable.enviados).toHaveLength(2);
        fiable.acusaTodo();
        await mandar(gesto(0.2));
        await mandar(gesto(0.3));
        rapido.contesta(rapido.enviados[0].nonce, motivo);
        rapido.contesta(rapido.enviados[1].nonce);
        await vi.advanceTimersByTimeAsync(600);
        expect(rapido.enviados).toHaveLength(2);
        expect(fiable.enviados).toHaveLength(2);
        expect(destino.instantanea().motivo).toBeUndefined();
    });

    it("la espera del vídeo sigue a la ida y vuelta medida", async () => {
        await abrir(true);
        await vi.advanceTimersByTimeAsync(1100);
        expect(receptor.jitterBufferTarget).toBe(0);
        rtt = 120;
        await vi.advanceTimersByTimeAsync(1100);
        expect(receptor.jitterBufferTarget).toBe(50);
    });
});

describe("aparato controlado", () => {
    it("dice que admite el segundo canal, contesta cada orden por donde llegó y todas pasan por la puerta", async () => {
        let peer!: PeerLike;
        const puerta: unknown[] = [];
        const viva = { token: TOKEN, de: "h".repeat(64), nivel: "controlar" };
        const origen = new OrigenPantalla({
            invocar: async (cmd) => (cmd === "control_pantalla_cuadro" ? new Uint8Array(0) : { ok: true, ancho: 8, alto: 8, giro: 0 }),
            iceServers: async () => [],
            crearPeer: () => (peer = {
                iceGatheringState: "complete", localDescription: null, onicegatheringstatechange: null, onconnectionstatechange: null, ondatachannel: null,
                addTrack: () => ({}), setRemoteDescription: async () => undefined, createAnswer: async () => ({ sdp: "v=0\r\nrespuesta" }), setLocalDescription: async () => undefined, addIceCandidate: async () => undefined, close: () => undefined,
            }),
            crearPintor: () => ({ pintar: async () => true, pista: () => ({}), flujo: () => ({}), liberar: () => undefined }),
            sesionViva: () => viva,
            recibirSobre: async (s) => { puerta.push(s); return { tipo: "respuesta", nonce: (s as { nonce: string }).nonce, ok: true, motivo: "ok" }; },
            esperar: () => new Promise((r) => setTimeout(r, 2)),
            ahora: () => Date.now(),
            anotar: () => undefined,
            sistemaOperativo: () => "linux",
        } satisfies DepsOrigen);
        const ctx = { sobre: {}, sesion: { token: TOKEN, nivel: "controlar" } };
        expect(await origen.ejecutar("pantalla-iniciar", {}, ctx)).toMatchObject({ canal_movimiento: true });
        for (const p of await trocear("v=0\r\noferta", "oferta")) await origen.ejecutar("pantalla-senal", { ...p }, ctx);
        const canal = (label: string) => { const salidas: string[] = []; const c: CanalLike = { label, onmessage: null, onclose: null, send: (d) => void salidas.push(JSON.parse(d).nonce), close: vi.fn() }; peer.ondatachannel!({ channel: c }); return { c, salidas }; };
        const fiable = canal("entrada");
        const rapido = canal("movimiento");
        fiable.c.onmessage!({ data: JSON.stringify({ nonce: "a" }) });
        rapido.c.onmessage!({ data: JSON.stringify({ nonce: "b" }) });
        await vi.waitFor(() => expect(puerta).toHaveLength(2));
        await vi.waitFor(() => expect([fiable.salidas, rapido.salidas]).toEqual([["a"], ["b"]]));
        await origen.parar("fin");
        expect(fiable.c.close).toHaveBeenCalled();
        expect(rapido.c.close).toHaveBeenCalled();
    });
});

describe("piezas puras", () => {
    it("solo es movimiento con los mismos dedos y ambos lados abajo", () => {
        expect(esMovimiento(gesto(0.2), gesto(0.1))).toBe(true);
        expect(esMovimiento(gesto(0.2), null)).toBe(false);
        expect(esMovimiento(gesto(0.2), gesto(0.1, false))).toBe(false);
        expect(esMovimiento(gesto(0.2, false), gesto(0.1))).toBe(false);
        expect(esMovimiento(gesto(0.2, true, 1), gesto(0.1))).toBe(false);
        expect(asentar({ ...gesto(0), dedos: [{ id: 3, puntos: [[0, 0, 1], [1, 1, 9]] }] }).dedos).toEqual([{ id: 3, puntos: [[1, 1, 0]] }]);
        expect([esperaAsiento(null), esperaAsiento(200), esperaAsiento(9000)]).toEqual([90, 300, 600]);
    });
    it("la espera del vídeo no oscila en el borde y se pone por la vía que haya", () => {
        expect([objetivoBuferMs(5, null), objetivoBuferMs(17, 0), objetivoBuferMs(17, 30), objetivoBuferMs(40, 0), objetivoBuferMs(75, 50), objetivoBuferMs(75, 30), objetivoBuferMs(90, 0)]).toEqual([0, 0, 30, 30, 50, 30, 50]);
        const viejo = { playoutDelayHint: null as number | null };
        expect(ponerBufer(viejo, 30)).toBe(true);
        expect(viejo.playoutDelayHint).toBe(0.03);
        expect(ponerBufer({}, 30)).toBe(false);
        expect(ponerBufer(null, 30)).toBe(false);
    });
    it("reengancha solo si llegan cuadros y no se pintan, espaciado y con tope; oculta o sin cuenta no hace nada", () => {
        const correr = (extra: Partial<{ fps: number; pintados: number | null; oculta: boolean }>) => {
            const v = new VigiaVideo();
            v.mirar({ ahora: 0, fps: 10, pintados: 5, oculta: false });
            const r: string[] = [];
            for (let t = 1000; t <= CONGELADO_MS * 20; t += 1000) r.push(v.mirar({ ahora: t, fps: 10, pintados: 5, oculta: false, ...extra }));
            return r;
        };
        const parado = correr({});
        expect(parado.filter((x) => x === "reenganchar")).toHaveLength(MAX_REENGANCHES);
        expect(parado.indexOf("reenganchar")).toBe(2);
        expect(parado.at(-1)).toBe("rendido");
        for (const e of [{ fps: 0 }, { pintados: null }, { oculta: true }]) expect(new Set(correr(e))).toEqual(new Set(["bien"]));
    });
    it("VPN1224D · con imagen a la vista no juzga un contador que nunca ha crecido; si creció y se para, sí", () => {
        const v = new VigiaVideo();
        const m = { fps: 1.5, conImagen: true, oculta: false };
        const quieto: string[] = [];
        for (let t = 0; t <= CONGELADO_MS * 30; t += 1000) quieto.push(v.mirar({ ...m, ahora: t, pintados: 0 }));
        expect(new Set(quieto)).toEqual(new Set(["bien"]));
        const t0 = CONGELADO_MS * 40;
        v.mirar({ ...m, ahora: t0, pintados: 3 });
        const parado: string[] = [];
        for (let t = 1000; t <= CONGELADO_MS * 20; t += 1000) parado.push(v.mirar({ ...m, ahora: t0 + t, pintados: 3 }));
        expect(parado.filter((x) => x === "reenganchar")).toHaveLength(MAX_REENGANCHES);
        expect(parado.at(-1)).toBe("rendido");
    });
    it("VPN1224D · cuenta los cuadros presentados aunque el total del navegador no se mueva, y sin duplicar tras reenganchar", () => {
        const pendientes = new Map<number, () => void>();
        let n = 0;
        const video = {
            videoWidth: 332,
            readyState: 4,
            getVideoPlaybackQuality: () => ({ totalVideoFrames: 0 }),
            requestVideoFrameCallback: (cb: () => void) => (pendientes.set(++n, cb), n),
            cancelVideoFrameCallback: (id: number) => void pendientes.delete(id),
        };
        const cuadro = () => { const cbs = [...pendientes.values()]; pendientes.clear(); cbs.forEach((cb) => cb()); };
        const c = new ContadorPintados(video);
        expect(c.leer()).toEqual({ pintados: 0, conImagen: true });
        cuadro();
        c.reenganchar();
        cuadro();
        expect(c.leer().pintados).toBe(2);
        c.soltar();
        cuadro();
        expect(c.leer().pintados).toBe(2);
        expect(new ContadorPintados({ videoWidth: 0, readyState: 0 }).leer()).toEqual({ pintados: null, conImagen: false });
    });
});
