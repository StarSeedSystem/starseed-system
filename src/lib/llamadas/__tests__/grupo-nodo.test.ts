/**
 * NEN1222G · Llamada de grupo con un nodo de encuentro (GR-10) y mezcla de caminos (GR-05).
 * Motores, canales y cifrado de verdad; son falsos el enlace local, el nodo (fetch y WebSocket), los medios y WebRTC.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { EnlaceLocalVivo } from "@/lib/malla/registro-enlaces-locales";
import type { MotorLlamada as Motor } from "@/lib/llamadas/motor";
import type { ConexionCanal } from "@/lib/llamadas/senalizacion";
import type { MetaPresencia, SenalLlamada } from "@/lib/llamadas/tipos";

const h = vi.hoisted(() => ({ yo: "a", motores: [] as unknown[], servidor: null as unknown }));
const NOMBRES: Record<string, string> = { a: "Ana", b: "Bea", c: "Carlos" };
const identidad = (id: string) => ({ base: id, uid: id, nombre: NOMBRES[id], avatar: null, invitado: false });

vi.mock("@/lib/llamadas/identidad", () => ({ miIdentidad: async () => identidad(h.yo), clavePestana: (b: string) => b }));
vi.mock("@/lib/llamadas/acciones", () => ({ hayLlamadaEnCurso: () => false, activarLlamada: (a: { motor: unknown }) => h.motores.push(a.motor) }));
vi.mock("@/lib/llamadas/medios", () => {
    const stream = () => {
        const pista = { kind: "audio", enabled: true, readyState: "live", muted: false, stop: () => undefined, getSettings: () => ({}) };
        return { id: "s", getTracks: () => [pista], getAudioTracks: () => [pista], getVideoTracks: () => [], addTrack: () => undefined, removeTrack: () => undefined };
    };
    return { soportaLlamadas: () => true, obtenerMedios: async () => ({ stream: stream(), aviso: null, error: null }), listarDispositivos: async () => ({ microfonos: [], camaras: [], altavoces: [] }), pararStream: () => undefined };
});
vi.mock("@/lib/llamadas/senalizacion", () => ({ abrirCanalLlamada: (_s: string, o: { clave: string }) => (h.servidor as Sala).entrar(o.clave) }));

import { MotorLlamada } from "@/lib/llamadas/motor";
import { leerMensajeGrupo, paresSinEnlace, salaGrupoMalla } from "@/lib/llamadas/grupo-malla";
import { empezarLlamadaGrupoMalla, iniciarGrupoMalla, unirseAGrupoMalla } from "@/lib/llamadas/grupo-malla-motor";
import { __reiniciarLlamadas, leerLlamadas, quitarTimbre } from "@/lib/llamadas/store";
import { __vaciarRegistroEnlacesLocales, enlacesLocalesVivos, quitarEnlaceLocal, registrarEnlaceLocal } from "@/lib/malla/registro-enlaces-locales";
import { guardarNodo, guardarServidorSesion } from "@/lib/nodos-encuentro/nodos";
import { crearClaveSobre } from "@/lib/nodos-encuentro/sobre";

const motores = () => h.motores as Motor[];
const ids = (m: Motor) => m.estado().participantes.map((p) => p.id).sort();
const hasta = (fn: () => void) => vi.waitFor(fn, { interval: 2, timeout: 3_000 });
const tic = async () => { for (let i = 0; i < 20; i += 1) await new Promise((r) => setTimeout(r, 0)); };

let pcs: PCFalsa[] = [];
class PCFalsa {
    signalingState = "stable";
    iceConnectionState = "new";
    localDescription: { type: string; sdp: string } | null = null;
    remoteDescription: unknown = null;
    onnegotiationneeded: (() => void) | null = null;
    constructor(readonly config: RTCConfiguration) { pcs.push(this); }
    addTrack(track: unknown) {
        queueMicrotask(() => this.signalingState === "stable" && !this.remoteDescription && this.onnegotiationneeded?.());
        return { track, replaceTrack: async () => undefined };
    }
    async setLocalDescription(d?: { type: string }) {
        const type = this.signalingState === "have-remote-offer" ? "answer" : "offer";
        this.localDescription = d?.type === "rollback" ? null : { type, sdp: type };
        this.signalingState = d?.type === "rollback" || type === "answer" ? "stable" : "have-local-offer";
    }
    async setRemoteDescription(d: { type: string }) {
        this.signalingState = d.type === "offer" ? "have-remote-offer" : "stable";
        this.remoteDescription = d;
    }
    async addIceCandidate() { /* sin efecto */ }
    async getStats() { return new Map(); }
    restartIce() { /* sin efecto */ }
    close() { /* sin efecto */ }
}

/** El nodo: saluda, reparte los sobres y, si se le dice, no admite a quien llega. */
class NodoFalso {
    static todos: NodoFalso[] = [];
    static rechaza = false;
    readyState = 1;
    dentro = false;
    onopen: (() => void) | null = null;
    onmessage: ((ev: { data: string }) => void) | null = null;
    onclose: ((ev: { code: number }) => void) | null = null;
    constructor() {
        NodoFalso.todos.push(this);
        queueMicrotask(() => this.onopen?.());
    }
    send(texto: string) {
        if (this.dentro) return NodoFalso.todos.forEach((o) => o !== this && o.dentro && o.onmessage?.({ data: texto }));
        if (NodoFalso.rechaza) return this.onclose?.({ code: 1008 });
        this.dentro = true;
        this.onmessage?.({ data: '{"t":"listo","n":1}' });
    }
    close() { this.dentro = false; }
}

/** Canal en memoria para varios; `mudos`: su salida ya no llega a los demás (canal cortado). */
class Sala {
    mudos = new Set<string>();
    private gente = new Map<string, { meta: MetaPresencia | null; p: (l: MetaPresencia[]) => void; s: (s: SenalLlamada) => void }>();
    private avisar() {
        const lista = Array.from(this.gente.values()).flatMap((g) => (g.meta ? [g.meta] : []));
        for (const g of Array.from(this.gente.values())) queueMicrotask(() => g.p(lista));
    }
    entrar(clave: string): ConexionCanal {
        const yo = { meta: null as MetaPresencia | null, p: (_: MetaPresencia[]) => undefined as void, s: (_: SenalLlamada) => undefined as void };
        this.gente.set(clave, yo);
        const poner = (m: MetaPresencia | null) => { if (!this.mudos.has(clave)) { yo.meta = m; this.avisar(); } };
        return {
            sesionId: "s", tema: "sala", clave: () => clave, suscrito: () => true, estado: () => "dentro", presencia: () => [],
            onPresencia: (cb) => { yo.p = cb; return () => { yo.p = () => undefined; }; },
            onSenal: (cb) => { yo.s = cb; return () => { yo.s = () => undefined; }; },
            onSuscrito: () => () => undefined, onEstado: () => () => undefined,
            enviar: (s) => { if (!this.mudos.has(clave)) this.gente.forEach((g) => g !== yo && queueMicrotask(() => g.s(s))); },
            publicar: poner, retirar: () => poner(null), soltar: () => undefined,
        };
    }
}

/** Los timbres (`llg.*`) esperan a que la prueba «sea» el aparato que los recibe; las señales van solas. */
let correo: Array<{ para: string; dar: () => void }> = [];
let timbrados: string[] = [];
function enlace(a: string, b: string): [EnlaceLocalVivo, EnlaceLocalVivo] {
    const oyentes: Record<string, Set<(d: string) => void>> = { [a]: new Set(), [b]: new Set() };
    const extremo = (yo: string, otro: string): EnlaceLocalVivo => ({
        id: `local:${yo}-${otro}`, par: { nombre: NOMBRES[otro], uid: otro }, desde: 0,
        abierto: () => true, rttMs: () => null, ruta: () => null, capacidadKbps: () => null, enviarBinario: () => true, bufferedAmount: () => 0,
        enviar: (t) => {
            const dar = () => oyentes[otro].forEach((cb) => cb(t));
            if (!t.startsWith('{"t":"llg.')) queueMicrotask(dar);
            else { timbrados.push(t); correo.push({ para: otro, dar }); }
            return true;
        },
        alMensaje: (cb) => { oyentes[yo].add(cb); return () => void oyentes[yo].delete(cb); },
        ponerPistas: async () => true, alFlujoRemoto: () => () => undefined, cerrar: () => undefined,
    });
    return [extremo(a, b), extremo(b, a)];
}
async function ser(quien: string, enlaces: EnlaceLocalVivo[]) {
    h.yo = quien;
    enlacesLocalesVivos().forEach((e) => quitarEnlaceLocal(e.id));
    enlaces.forEach((e) => registrarEnlaceLocal(e));
    const mio = correo.filter((c) => c.para === quien);
    correo = correo.filter((c) => c.para !== quien);
    mio.forEach((c) => c.dar());
    await tic();
}

const token = crearClaveSobre();
const TURN = { urls: "turn:nodo.example:3478", username: "u", credential: crearClaveSobre() };
let parar: () => void = () => undefined;
const responder = (u: string) => {
    if (u.endsWith("/v1/pase")) return { pase: `1800000000.${crearClaveSobre()}`, caduca: 1_800_000_000 };
    return u.endsWith("/v1/turn") ? { iceServers: [TURN], caduca: 1_800_000_000 } : { ok: true, version: 1, modo: "privado", nombre: "Mi nodo" };
};
beforeEach(() => {
    const guardado = new Map<string, string>();
    vi.stubGlobal("localStorage", { getItem: (k: string) => guardado.get(k) ?? null, setItem: (k: string, v: string) => void guardado.set(k, v) });
    vi.stubGlobal("RTCPeerConnection", PCFalsa);
    vi.stubGlobal("WebSocket", NodoFalso);
    vi.stubGlobal("fetch", vi.fn(async (u: string) => new Response(JSON.stringify(responder(u)))));
    pcs = [];
    correo = [];
    timbrados = [];
    h.motores = [];
    h.servidor = new Sala();
    NodoFalso.todos = [];
    NodoFalso.rechaza = false;
    __vaciarRegistroEnlacesLocales();
    __reiniciarLlamadas();
    parar = iniciarGrupoMalla();
});
afterEach(() => {
    motores().forEach((m) => m.colgar());
    parar();
    vi.unstubAllGlobals();
});

/** Ana llama; Bea y Carlos tienen enlace con ella y ninguno entre sí. */
async function llamarATres(servidor: "auto" | "nodo" | "solo-nodo", alLlegar: (quien: string) => void = () => undefined) {
    const nodo = guardarNodo({ nombre: "Mi nodo", url: "https://nodo.example", modo: "privado", token });
    guardarServidorSesion("llamada", { servidor, nodoId: nodo?.id });
    const [ab, ba] = enlace("a", "b");
    const [ac, ca] = enlace("a", "c");
    await ser("a", [ab, ac]);
    const r = await empezarLlamadaGrupoMalla({ hiloId: "h", tipoChat: "grupo", tipo: "audio", titulo: "T", miembros: ["a", "b", "c"] });
    if (!r.ok) return r;
    for (const [quien, e] of [["b", ba], ["c", ca]] as const) {
        await ser(quien, [e]);
        const t = leerLlamadas().timbres[0];
        quitarTimbre(t.sesionId);
        alLlegar(quien);
        expect(await unirseAGrupoMalla(t)).toMatchObject({ ok: true });
    }
    await ser("a", [ab, ac]);
    return r;
}
const SIN_ENLACE = /Bea y Carlos no tienen enlace/;

describe("grupo por el nodo (GR-10)", () => {
    it("Bea y Carlos solo comparten el nodo: los tres se ven, negocian una vez por pareja y no hay aviso", async () => {
        await llamarATres("nodo");
        await hasta(() => motores().forEach((m) => expect(ids(m)).toEqual(["a", "b", "c"])));
        await hasta(() => expect(pcs.every((pc) => pc.signalingState === "stable" && pc.remoteDescription)).toBe(true));
        expect(pcs).toHaveLength(6);
        expect(pcs.every((pc) => pc.config.iceServers?.length === 1)).toBe(true);
        expect(motores()[0].estado().aviso).toBeNull();
        expect(JSON.parse(timbrados[0]).nodo).toMatchObject({ u: "https://nodo.example", m: "nodo", n: "Mi nodo" });
        expect(timbrados.join()).not.toContain(token);
    });

    it("si el nodo no admite a Carlos, la pareja sin camino se dice y Ana sigue con los dos", async () => {
        await llamarATres("nodo", (q) => { NodoFalso.rechaza = q === "c"; });
        await hasta(() => expect(motores()[0].estado().aviso).toMatch(SIN_ENLACE));
        expect(motores().map(ids)).toEqual([["a", "b", "c"], ["a", "b"], ["a", "c"]]);
    });

    it("sin nodo elegido todo es como antes: ni campo, ni conexión, y el aviso de siempre", async () => {
        await llamarATres("auto");
        expect(motores().map(ids)).toEqual([["a", "b", "c"], ["a", "b"], ["a", "c"]]);
        expect(motores()[0].estado().aviso).toMatch(SIN_ENLACE);
        expect(timbrados.some((t) => t.includes('"nodo"'))).toBe(false);
        expect(NodoFalso.todos).toHaveLength(0);
        expect(fetch).not.toHaveBeenCalled();
    });

    it("un nodo que no contesta: «Únicamente mi nodo» no llama y dice por qué; «nodo» sigue por los enlaces", async () => {
        vi.stubGlobal("fetch", async () => { throw new Error("sin red"); });
        expect(await llamarATres("solo-nodo")).toMatchObject({ ok: false, motivo: expect.stringContaining("No se ha llamado") });
        expect(timbrados).toEqual([]);
        expect(await llamarATres("nodo")).toMatchObject({ ok: true });
        expect(timbrados[0]).not.toContain('"nodo"');
        expect(ids(motores()[0])).toEqual(["a", "b", "c"]);
    });

    it("un nodo mal formado se descarta y la invitación sigue valiendo", () => {
        const base = { t: "llg.inv", v: 1, s: salaGrupoMalla("h", "x"), h: "h", tc: "grupo", tipo: "audio", video: false, de: { uid: "a", nombre: "Ana" }, miembros: ["a", "b"], ts: 1_000 };
        const nodo = { u: "https://nodo.example", s: `ll-${"0a".repeat(16)}`, k: crearClaveSobre(), p: `99.${crearClaveSobre()}`, m: "nodo", n: "Mi nodo" };
        expect(leerMensajeGrupo(base, 1_000)).toEqual(base);
        expect(leerMensajeGrupo({ ...base, nodo: { ...nodo, extra: 1 } }, 1_000)).toEqual({ ...base, nodo });
        for (const roto of [null, "x", {}, { ...nodo, u: "http://ejemplo.com" }, { ...nodo, k: "corta" }]) expect(leerMensajeGrupo({ ...base, nodo: roto }, 1_000)).toEqual(base);
    });

    it("solo une a una pareja que los DOS estén en el nodo", () => {
        const p = (uid: string, nodo?: boolean) => ({ uid, nombre: NOMBRES[uid], alcanza: ["a"], ...(nodo === undefined ? {} : { nodo }) });
        expect(paresSinEnlace([p("b", true), p("c", true)])).toEqual([]);
        expect(paresSinEnlace([p("b", true), p("c")])).toEqual([["Bea", "Carlos"]]);
    });
});

describe("mezcla de caminos en la misma llamada (GR-05)", () => {
    it("a quien se oye por internet y por la malla: sale una vez, negocia una vez y, al colgar, no reaparece", async () => {
        const directo = new Sala();
        const servidor = h.servidor as Sala;
        const entrar = async (id: string, porMalla: boolean) => {
            const m = new MotorLlamada({ sesionId: "s", yo: identidad(id), tema: "llamada:s", iceServers: [], canalesDirectos: porMalla ? () => [directo.entrar(id)] : undefined });
            h.motores.push(m);
            await m.prepararMedios({ audio: true, video: false });
            m.entrar();
            await tic();
            return m;
        };
        const a = await entrar("a", true);
        const b = await entrar("b", true);
        const c = await entrar("c", false);
        expect([a, b, c].map(ids)).toEqual(Array(3).fill(["a", "b", "c"]));
        expect(pcs).toHaveLength(6);
        expect(pcs.every((pc) => pc.signalingState === "stable" && pc.remoteDescription)).toBe(true);
        // Bea cuelga con internet cortado: su «adiós» solo llega por la malla y el servidor aún la da por presente.
        servidor.mudos.add("b");
        b.colgar();
        await tic();
        expect(ids(a)).toEqual(["a", "c"]);
        expect(pcs).toHaveLength(6);
        // Si vuelve a entrar, se la ve otra vez.
        servidor.mudos.clear();
        await entrar("b", true);
        expect(ids(a)).toEqual(["a", "b", "c"]);
    });
});
