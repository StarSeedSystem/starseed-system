/**
 * VOZ1216 · Los dos fallos de voz de la ronda real del 16-12 (Mac ⇄ tableta, misma Wi-Fi, 0.6.1-prueba.87).
 *
 *  A) Silencio de 34 s con Wi-Fi bueno: la directora (la tableta) arrancó la voz por Bluetooth con WebRTC conectado y sano, la Mac
 *     la siguió, la voz por datos quedó «bajo el suelo» y las dos dejaron de mandar el micro por WebRTC.
 *  B) Forzar «Bluetooth» en el lado que NO dirige dejaba sordo al que forzó: la directora (en WebRTC) ignoraba el saludo.
 *
 * Aquí se reproducen las dos secuencias con el motor entero (dos MotorLlamada, enlace de datos en memoria, WebRTC de pega con
 * estadísticas que se pueden mover) y se comprueba lo que tiene que quedar: la directora no arranca voz por datos con la de WebRTC
 * sana; quien sigue sin recibir audio útil sigue mandando y oyendo por WebRTC y vuelve en ~3 s avisando con el «fin» de carril; un
 * carril forzado a mano se respeta en los dos lados; si el otro no puede, hay rechazo, aviso en español y nadie se queda sordo.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Identidad } from "@/lib/llamadas/identidad";
import type { ConexionCanal } from "@/lib/llamadas/senalizacion";
import { fijarSumideroDiagnostico } from "@/lib/llamadas/voz-datos/diagnostico";
import { fabricaCodecsSimples, type AudioVoz, type RelojVoz, type TransporteVoz } from "@/lib/llamadas/voz-datos/sesion";
import { armarControl, leerControl } from "@/lib/llamadas/voz-datos/paquete";
import { anuncioPropio } from "@/lib/llamadas/capacidades";
import { textoRechazoVozForzada } from "@/lib/llamadas/carriles";
import { extraerMetricasAudio } from "@/lib/llamadas/calidad";

vi.mock("@/lib/llamadas/senalizacion", () => ({ abrirCanalLlamada: () => null }));

type Dueno = "mac" | "tab";
let duenoActual: Dueno = "mac";

class PistaFalsa {
    enabled = true;
    readyState = "live";
    muted = false;
    dueno: Dueno = duenoActual;
    stop = vi.fn(() => {
        this.readyState = "ended";
    });
    onended: (() => void) | null = null;
    constructor(public kind: "audio" | "video") {}
    getSettings() {
        return { deviceId: `${this.kind}-1` };
    }
}

class StreamFalso {
    id = `s-${Math.random().toString(36).slice(2, 8)}`;
    constructor(public pistas: PistaFalsa[] = []) {}
    getTracks() {
        return this.pistas;
    }
    getAudioTracks() {
        return this.pistas.filter((p) => p.kind === "audio");
    }
    getVideoTracks() {
        return this.pistas.filter((p) => p.kind === "video");
    }
    addTrack(p: PistaFalsa) {
        if (!this.pistas.includes(p)) this.pistas.push(p);
    }
    removeTrack(p: PistaFalsa) {
        this.pistas = this.pistas.filter((x) => x !== p);
    }
}

vi.mock("@/lib/llamadas/medios", () => ({
    obtenerMedios: vi.fn(async (p: { audio: boolean; video: boolean }) => ({
        stream: new StreamFalso([...(p.audio ? [new PistaFalsa("audio")] : []), ...(p.video ? [new PistaFalsa("video")] : [])]),
        error: null,
        aviso: null,
    })),
    obtenerPista: vi.fn(async (tipo: "audio" | "video") => ({ pista: new PistaFalsa(tipo), error: null })),
    obtenerPantalla: vi.fn(async () => ({ pista: new PistaFalsa("video"), error: null })),
    listarDispositivos: vi.fn(async () => ({ microfonos: [], camaras: [], altavoces: [] })),
    pararStream: vi.fn((s: StreamFalso | null) => s?.getTracks().forEach((t) => t.stop())),
}));

vi.mock("@/lib/llamadas/identidad", () => ({ clavePestana: (base: string) => `${base}:t` }));

/** Lo que mide cada WebRTC de pega: entra audio y vídeo, con pérdidas y rtt que la prueba mueve. */
interface Medida {
    fluye: boolean;
    rttMs: number;
    /** Paquetes de audio perdidos por cada 50 recibidos. */
    perdidaAudio: number;
    /** Paquetes de vídeo perdidos por cada 70 recibidos. */
    perdidaVideo: number;
    audioBytes: number;
    audioRecibidos: number;
    audioPerdidos: number;
    videoBytes: number;
    videoRecibidos: number;
    videoPerdidos: number;
}
const medidaNueva = (): Medida => ({ fluye: true, rttMs: 11, perdidaAudio: 0, perdidaVideo: 0, audioBytes: 0, audioRecibidos: 0, audioPerdidos: 0, videoBytes: 0, videoRecibidos: 0, videoPerdidos: 0 });
let medidas: Record<Dueno, Medida> = { mac: medidaNueva(), tab: medidaNueva() };

let pcs: PCFalsa[] = [];

class PCFalsa {
    signalingState: RTCSignalingState = "stable";
    iceConnectionState: RTCIceConnectionState = "new";
    connectionState: RTCPeerConnectionState = "new";
    localDescription: RTCSessionDescriptionInit | null = null;
    remoteDescription: RTCSessionDescriptionInit | null = null;
    dueno: Dueno | null = null;
    /** Cada vez que se pone (o se quita, con null) la pista de audio del emisor. */
    audioPuesto: Array<PistaFalsa | null> = [];
    reinicios = 0;
    private n = 0;
    private negociando = false;
    onicecandidate: ((ev: unknown) => void) | null = null;
    ontrack: ((ev: unknown) => void) | null = null;
    onnegotiationneeded: (() => void) | null = null;
    oniceconnectionstatechange: (() => void) | null = null;
    onconnectionstatechange: (() => void) | null = null;
    constructor(public config: RTCConfiguration) {
        pcs.push(this);
    }
    addTrack(p: PistaFalsa) {
        this.dueno = p.dueno;
        if (p.kind === "audio") this.audioPuesto.push(p);
        if (!this.negociando) {
            this.negociando = true;
            queueMicrotask(() => {
                this.negociando = false;
                if (this.signalingState === "stable") this.onnegotiationneeded?.();
            });
        }
        return {
            track: p,
            replaceTrack: vi.fn(async (nueva: PistaFalsa | null) => {
                if (p.kind === "audio") this.audioPuesto.push(nueva);
            }),
        };
    }
    /** ¿Lleva ahora el micro por WebRTC? */
    get mandaAudio(): boolean {
        return this.audioPuesto.length > 0 && this.audioPuesto[this.audioPuesto.length - 1] !== null;
    }
    async setLocalDescription(d?: RTCSessionDescriptionInit) {
        await Promise.resolve();
        if (d?.type === "rollback") {
            this.signalingState = "stable";
            this.localDescription = null;
            return;
        }
        if (this.signalingState === "have-remote-offer") {
            this.localDescription = { type: "answer", sdp: `respuesta-${++this.n}` };
            this.signalingState = "stable";
        } else {
            this.localDescription = { type: "offer", sdp: `oferta-${++this.n}` };
            this.signalingState = "have-local-offer";
        }
    }
    async setRemoteDescription(d: RTCSessionDescriptionInit) {
        await Promise.resolve();
        if (d.type === "offer") {
            if (this.signalingState === "have-local-offer") throw new Error("glare sin rollback");
            this.signalingState = "have-remote-offer";
        } else {
            this.signalingState = "stable";
        }
        this.remoteDescription = d;
    }
    async addIceCandidate() {
        /* sin efecto */
    }
    restartIce() {
        this.reinicios++;
    }
    async getStats() {
        const m = medidas[this.dueno ?? "mac"];
        if (m.fluye) {
            m.audioBytes += 8_000;
            m.audioRecibidos += 50;
            m.audioPerdidos += m.perdidaAudio;
            m.videoBytes += 60_000;
            m.videoRecibidos += 70;
            m.videoPerdidos += m.perdidaVideo;
        }
        return new Map<string, Record<string, unknown>>([
            ["t", { type: "transport", id: "t", selectedCandidatePairId: "p" }],
            ["p", { type: "candidate-pair", id: "p", nominated: true, state: "succeeded", currentRoundTripTime: m.rttMs / 1000 }],
            ["a", { type: "inbound-rtp", id: "a", kind: "audio", bytesReceived: m.audioBytes, packetsReceived: m.audioRecibidos, packetsLost: m.audioPerdidos, jitter: 0.012 }],
            ["v", { type: "inbound-rtp", id: "v", kind: "video", bytesReceived: m.videoBytes, packetsReceived: m.videoRecibidos, packetsLost: m.videoPerdidos, jitter: 0.02 }],
        ]);
    }
    close() {
        /* sin efecto */
    }
    fijarIce(estado: RTCIceConnectionState) {
        this.iceConnectionState = estado;
        this.oniceconnectionstatechange?.();
    }
}

const { MotorLlamada } = await import("@/lib/llamadas/motor");
const { abrirCanalLlamadaPorTransporte } = await import("@/lib/llamadas/canal-enlace-transporte");
type DepsCanal = Parameters<typeof abrirCanalLlamadaPorTransporte>[3];
type Motor = InstanceType<typeof MotorLlamada>;
type OpcionesVozDatos = NonNullable<ConstructorParameters<typeof MotorLlamada>[0]["vozDatos"]>;

/* ─────────────────────────────────── Ayudas ─────────────────────────────────── */

async function esperarHasta(cond: () => boolean, ms = 4000) {
    const fin = Date.now() + ms;
    while (!cond() && Date.now() < fin) await new Promise((r) => setTimeout(r, 10));
    if (!cond()) throw new Error("la condición no se cumplió a tiempo");
}
const pausa = (ms: number) => new Promise((r) => setTimeout(r, ms));

function yo(base: string): Identidad {
    return { base, uid: base, nombre: base.toUpperCase(), avatar: null, invitado: false };
}

/** El reloj de la llamada: el real más un salto que la prueba mueve (así «3 s sin mejorar» no cuesta 3 s). */
const reloj: RelojVoz & { salto: number } = {
    salto: 0,
    ahora: () => Date.now() + reloj.salto,
    cada(fn: () => void, ms: number) {
        const h = setInterval(fn, ms);
        return () => clearInterval(h);
    },
};

/** La señalización: solo Bluetooth (con acuse), como en el caso real. */
function redBle() {
    const oyentes: Record<string, Set<(m: { cuerpo: unknown; origen: { tipo: string } }) => void>> = { neuronA: new Set(), neuronB: new Set() };
    const lado = (mio: "neuronA" | "neuronB", otro: "neuronA" | "neuronB"): DepsCanal => ({
        enviar: async (_neurona, cuerpo) => {
            const copia: unknown = JSON.parse(JSON.stringify(cuerpo));
            queueMicrotask(() => oyentes[otro].forEach((cb) => cb({ cuerpo: copia, origen: { tipo: "ble" } })));
            return { ok: true, via: "ble" };
        },
        alRecibir: (cb) => {
            oyentes[mio].add(cb);
            return () => void oyentes[mio].delete(cb);
        },
        hayEnlace: () => true,
        yo: () => mio,
        esperar: async () => undefined,
    });
    return { mac: lado("neuronA", "neuronB"), tableta: lado("neuronB", "neuronA") };
}

/** Lo que cruzó el enlace de datos, con quién lo mandó. */
const cruzado: Array<{ de: "a" | "b"; texto: string }> = [];

/** Un enlace de datos entre los dos aparatos. `tipoB`: el tipo de enlace que ve el lado b («ble», «nativo»…). */
const perder: { desde: "a" | "b" | null } = { desde: null };

function enlaceDatos(tipoA = "ble", tipoB = "ble") {
    const oyentes = { a: new Set<(t: string) => void>(), b: new Set<(t: string) => void>() };
    const lado = (mio: "a" | "b", otro: "a" | "b", tipo: string): TransporteVoz => ({
        enviar(t) {
            cruzado.push({ de: mio, texto: t });
            if (perder.desde === mio) return "ok"; // el enlace traga lo que sale de este lado (se anotó, no llega)
            queueMicrotask(() => oyentes[otro].forEach((cb) => cb(t)));
            return "ok";
        },
        enviarVideo(t) {
            queueMicrotask(() => oyentes[otro].forEach((cb) => cb(t)));
            return "ok";
        },
        colaVozBytes: () => 0,
        colaVideoBytes: () => 0,
        ocupado: () => false,
        alRecibir(cb) {
            oyentes[mio].add(cb);
            return () => void oyentes[mio].delete(cb);
        },
        abierto: () => true,
        info: () => ({ tipo, cifrada: true }),
        capacidadKbps: () => 480,
    });
    return { a: lado("a", "b", tipoA), b: lado("b", "a", tipoB) };
}

/** Un micro que da voz de verdad (para que la voz por datos tenga qué mandar) y cuenta lo que se oye. */
function audioConVoz(oidos: { n: number }): AudioVoz {
    let h: ReturnType<typeof setInterval> | null = null;
    return {
        iniciar: async (alTrama) => {
            h = setInterval(() => alTrama(new Int16Array(320).fill(3000)), 20);
            return true;
        },
        reproducir: () => {
            oidos.n++;
        },
        detener: () => {
            if (h) clearInterval(h);
            h = null;
        },
    };
}

const motores: Motor[] = [];
const hitos: string[] = [];

interface Escenario {
    mac: Motor;
    tab: Motor;
    /** Cuántos fragmentos de voz por datos ha reproducido cada lado. */
    oidos: Record<Dueno, { n: number }>;
    pc: (d: Dueno) => PCFalsa;
    /** El enlace de datos: `a` es el lado de la Mac, `b` el de la tableta. */
    datos: ReturnType<typeof enlaceDatos>;
}

/**
 * La Mac y la tableta, con WebRTC conectado. `directora`: quién dirige la negociación (el id menor). `sinAudioTab`: la tableta
 * no puede capturar audio por el enlace de datos. `tipoTab`: el enlace que ve la tableta.
 */
async function escenario(o: { directora: Dueno; sinAudioTab?: boolean; tipoTab?: string } = { directora: "tab" }): Promise<Escenario> {
    const red = redBle();
    const datos = enlaceDatos("ble", o.tipoTab ?? "ble");
    const oidos = { mac: { n: 0 }, tab: { n: 0 } };
    const canalMac = abrirCanalLlamadaPorTransporte("neuronB", "s1", "x:t", red.mac);
    const canalTab = abrirCanalLlamadaPorTransporte("neuronA", "s1", "y:t", red.tableta);
    const voz = (transporte: TransporteVoz, vecina: string, d: Dueno): OpcionesVozDatos => ({
        neurona: vecina,
        transporteHacia: () => transporte,
        hayRutaIp: () => true,
        crearAudio: () => (d === "tab" && o.sinAudioTab ? null : audioConVoz(oidos[d])),
        codecs: () => fabricaCodecsSimples(),
        intervaloMs: 20,
        reloj,
    });
    // La directora es el id menor: a < b.
    const idMac = o.directora === "mac" ? "a" : "b";
    const idTab = o.directora === "tab" ? "a" : "b";
    const mac = new MotorLlamada({ sesionId: "s1", yo: yo(idMac), canalesDirectos: () => [canalMac], vozDatos: voz(datos.a, "neuronB", "mac"), intervaloNivelMs: 60_000, intervaloStatsMs: 100 });
    const tab = new MotorLlamada({ sesionId: "s1", yo: yo(idTab), canalesDirectos: () => [canalTab], vozDatos: voz(datos.b, "neuronA", "tab"), intervaloNivelMs: 60_000, intervaloStatsMs: 100 });
    motores.push(mac, tab);
    duenoActual = "mac";
    await mac.prepararMedios({ audio: true, video: false });
    duenoActual = "tab";
    await tab.prepararMedios({ audio: true, video: false });
    mac.entrar();
    tab.entrar();
    await esperarHasta(() => mac.estado().contestada && tab.estado().contestada);
    await esperarHasta(() => pcs.length >= 2 && pcs.every((p) => p.dueno !== null));
    for (const p of pcs) p.fijarIce("connected");
    await esperarHasta(() => pcs.every((p) => p.iceConnectionState === "connected"));
    const pc = (d: Dueno) => pcs.find((p) => p.dueno === d)!;
    return { mac, tab, oidos, pc, datos };
}

beforeEach(() => {
    pcs = [];
    hitos.length = 0;
    cruzado.length = 0;
    reloj.salto = 0;
    perder.desde = null;
    medidas = { mac: medidaNueva(), tab: medidaNueva() };
    fijarSumideroDiagnostico((l) => hitos.push(`${l.hito}${l.detalle ? ` ${l.detalle}` : ""}`));
    (globalThis as unknown as { RTCPeerConnection: unknown }).RTCPeerConnection = PCFalsa;
});

afterEach(() => {
    for (const m of motores.splice(0)) m.colgar();
    fijarSumideroDiagnostico(null);
    delete (globalThis as unknown as { RTCPeerConnection?: unknown }).RTCPeerConnection;
});

const vozDe = (m: Motor) => m.estado().carriles?.[0]?.voz ?? null;
const porDatos = (m: Motor) => m.estado().medio?.tipo === "enlace-datos";
const controlesDe = (de: "a" | "b") => cruzado.filter((c) => c.de === de).flatMap((c) => (leerControl(c.texto) ? [leerControl(c.texto)!] : []));

/* ══════════════ FALLO A · la directora no arranca voz por datos con la de WebRTC sana ══════════════ */

describe("VOZ1216 · fallo A: la directora no deja WebRTC mientras la voz por WebRTC va bien", () => {
    it("el vídeo que pierde paquetes no baja la VOZ a Bluetooth (la voz se juzga con el audio que entra, no con todo)", async () => {
        const { tab } = await escenario({ directora: "tab" });
        await esperarHasta(() => vozDe(tab) === "webrtc");
        // Entra audio limpio (0 % perdido, 11 ms de ida y vuelta), pero el vídeo pierde el 30 % y el jitter de todo sube.
        medidas.tab.perdidaVideo = 30;
        for (let i = 0; i < 12; i++) {
            reloj.salto += 7_000; // la evidencia sostenida de la voz son 6 s
            await pausa(60);
        }
        expect(porDatos(tab)).toBe(false);
        expect(vozDe(tab)).toBe("webrtc");
        expect(hitos.some((h) => h.includes("par=") && h.includes("motivo=carril:"))).toBe(false);
        expect(controlesDe("b").concat(controlesDe("a")).some((c) => c.k === "hola")).toBe(false);
    });

    it("sí se va a Bluetooth cuando el AUDIO de WebRTC de verdad se degrada (no se cierra la puerta a la caída real)", async () => {
        const { tab } = await escenario({ directora: "tab" });
        await esperarHasta(() => vozDe(tab) === "webrtc");
        medidas.tab.perdidaAudio = 20; // 20 de cada 70 paquetes de audio
        for (let i = 0; i < 12 && !porDatos(tab); i++) {
            reloj.salto += 7_000;
            await pausa(80);
        }
        await esperarHasta(() => porDatos(tab), 4000);
        expect(vozDe(tab)).toBe("ble-l2cap");
    });
});

/* ═══════ FALLO A · quien sigue a la otra por datos sin audio útil no se queda en silencio ═══════ */

describe("VOZ1216 · fallo A: la voz por datos sin audio útil no calla la de WebRTC", () => {
    it("el seguidor sigue mandando el micro por WebRTC y, si en ~3 s no llega audio por datos, vuelve a WebRTC avisando con el «fin» de carril", async () => {
        const { mac, datos, pc } = await escenario({ directora: "tab" });
        await esperarHasta(() => vozDe(mac) === "webrtc");
        // La directora «saluda» por Bluetooth y no llega a mandar audio por datos (en la Mac: paq=0).
        perder.desde = "a"; // lo que dice la Mac no llega a la tableta
        datos.b.enviar(armarControl({ s: "s1", k: "hola", codecs: ["adpcm"], ...anuncioPropio() }));
        await esperarHasta(() => porDatos(mac) && vozDe(mac) === "ble-l2cap");
        // Mientras la voz por datos no entregue nada, el micro sigue yendo por WebRTC (no se calla esa pista).
        expect(pc("mac").mandaAudio).toBe(true);
        reloj.salto += 1_000;
        await pausa(150);
        expect(pc("mac").mandaAudio).toBe(true);
        // A los ~3 s sin mejorar vuelve a WebRTC y se lo dice al otro.
        reloj.salto += 3_000;
        await esperarHasta(() => !porDatos(mac));
        expect(vozDe(mac)).toBe("webrtc");
        expect(pc("mac").mandaAudio).toBe(true);
        const fines = controlesDe("a").filter((c) => c.k === "fin");
        expect(fines.some((c) => (c.m ?? "").startsWith("carril:"))).toBe(true);
        expect(hitos.some((h) => h.startsWith("carril") && h.includes("flujo=voz") && h.includes("a=webrtc") && h.includes("voz-por-datos-sin-audio"))).toBe(true);
    });

    it("la directora ignora un saludo no forzado mientras su WebRTC va bien y le contesta con el «fin» de carril para que el otro vuelva ya", async () => {
        const { mac, tab } = await escenario({ directora: "tab" });
        await esperarHasta(() => vozDe(mac) === "webrtc" && vozDe(tab) === "webrtc");
        medidas.mac.perdidaAudio = 20; // la Mac (no dirige) ve mal su WebRTC y propone Bluetooth por su cuenta
        for (let i = 0; i < 8 && !controlesDe("a").some((c) => c.k === "hola"); i++) {
            reloj.salto += 7_000;
            await pausa(80);
        }
        await esperarHasta(() => controlesDe("a").some((c) => c.k === "hola"));
        await esperarHasta(() => hitos.some((h) => h.includes("hola-ignorado")));
        expect(porDatos(tab)).toBe(false);
        await esperarHasta(() => controlesDe("b").some((c) => c.k === "fin" && (c.m ?? "").startsWith("carril:")));
    });
});

/* ═════════════════ FALLO B · un carril forzado a mano se respeta en los dos lados ═════════════════ */

describe("VOZ1216 · fallo B: forzar el carril en el lado que no dirige", () => {
    it("la directora (en WebRTC) sigue el saludo FORZADO y la Mac oye por Bluetooth, no se queda sorda", async () => {
        const { mac, tab, oidos } = await escenario({ directora: "tab" });
        await esperarHasta(() => vozDe(mac) === "webrtc" && vozDe(tab) === "webrtc");
        mac.forzarCarril("voz", "ble-l2cap");
        await esperarHasta(() => porDatos(mac) && porDatos(tab) && vozDe(mac) === "ble-l2cap" && vozDe(tab) === "ble-l2cap");
        // El saludo lleva la marca de forzado (una versión anterior la ignora sin romperse).
        const hola = controlesDe("a").find((c) => c.k === "hola");
        expect(hola?.forz).toBe("ble-l2cap");
        expect(hitos.some((h) => h.includes("hola-ignorado"))).toBe(false);
        expect(vozDe(tab)).toBe("ble-l2cap");
        expect(vozDe(mac)).toBe("ble-l2cap");
        // La Mac oye a la tableta por la voz por datos.
        await esperarHasta(() => oidos.mac.n > 10);
        expect(mac.estado().carriles?.[0]?.forzados?.voz).toBe("ble-l2cap");
    });

    it("al volver a «Automático» todo vuelve a decidirlo la directora: los dos lados regresan a WebRTC si va bien", async () => {
        const { mac, tab } = await escenario({ directora: "tab" });
        await esperarHasta(() => vozDe(mac) === "webrtc" && vozDe(tab) === "webrtc");
        mac.forzarCarril("voz", "ble-l2cap");
        await esperarHasta(() => porDatos(mac) && porDatos(tab));
        mac.forzarCarril("voz", null);
        await esperarHasta(() => !porDatos(mac) && !porDatos(tab));
        expect(vozDe(mac)).toBe("webrtc");
        expect(vozDe(tab)).toBe("webrtc");
        // Y no se cuelan de nuevo a Bluetooth por su cuenta.
        reloj.salto += 10_000;
        await pausa(300);
        expect(porDatos(mac)).toBe(false);
        expect(porDatos(tab)).toBe(false);
    });

    it("si el otro aparato no puede (su enlace no es Bluetooth) recibe un rechazo, la interfaz lo dice en español y no se queda sordo", async () => {
        const { mac, tab, pc } = await escenario({ directora: "tab", tipoTab: "nativo" });
        await esperarHasta(() => vozDe(mac) === "webrtc");
        mac.forzarCarril("voz", "ble-l2cap");
        await esperarHasta(() => controlesDe("b").some((c) => c.k === "fin" && c.m === "carril:rechazo"));
        await esperarHasta(() => mac.estado().aviso === "El otro aparato no puede llevar la voz por Bluetooth ahora");
        expect(textoRechazoVozForzada("ble-l2cap")).toBe("El otro aparato no puede llevar la voz por Bluetooth ahora");
        // Nadie se queda sordo: la voz sigue por WebRTC en los dos lados y el micro de la Mac sigue saliendo por WebRTC.
        await esperarHasta(() => !porDatos(mac));
        expect(porDatos(tab)).toBe(false);
        expect(vozDe(mac)).toBe("webrtc");
        expect(pc("mac").mandaAudio).toBe(true);
        expect(pc("tab").mandaAudio).toBe(true);
        // Volver a «Automático» limpia el aviso.
        mac.forzarCarril("voz", null);
        await pausa(5); // el estado se publica en un microtask
        expect(mac.estado().aviso).toBeNull();
    });

    it("el otro aparato sin captura de audio tampoco puede: rechazo y sin silencio", async () => {
        const { mac, tab, pc } = await escenario({ directora: "tab", sinAudioTab: true });
        await esperarHasta(() => vozDe(mac) === "webrtc");
        mac.forzarCarril("voz", "ble-l2cap");
        await esperarHasta(() => mac.estado().aviso === "El otro aparato no puede llevar la voz por Bluetooth ahora");
        await esperarHasta(() => !porDatos(mac));
        expect(porDatos(tab)).toBe(false);
        expect(pc("mac").mandaAudio).toBe(true);
    });
});

/* ═════════════════ Revisión adversarial: rechazo viejo y pausa de 30 s con el audio ya degradado ═════════════════ */

describe("VOZ1216 · revisión: casos de borde", () => {
    it("un «fin carril:rechazo» que llega sin carril forzado (saludo viejo) no para nada ni pone un aviso sin carril que nombrar", async () => {
        const { mac, tab, datos } = await escenario({ directora: "tab" });
        await esperarHasta(() => vozDe(mac) === "webrtc" && vozDe(tab) === "webrtc");
        datos.b.enviar(armarControl({ s: "s1", k: "fin", m: "carril:rechazo" }));
        await pausa(60);
        expect(mac.estado().aviso ?? null).toBeNull();
        expect(vozDe(mac)).toBe("webrtc");
        expect(porDatos(mac)).toBe(false);
    });

    it("la pausa de 30 s tras volver a WebRTC no deja sin atender el saludo del otro si el audio de WebRTC ya se degradó", async () => {
        const { mac, datos } = await escenario({ directora: "tab" });
        await esperarHasta(() => vozDe(mac) === "webrtc");
        // La Mac sigue a la directora por datos sin audio útil y vuelve a WebRTC (arranca la pausa de saludos).
        perder.desde = "a";
        datos.b.enviar(armarControl({ s: "s1", k: "hola", codecs: ["adpcm"], ...anuncioPropio() }));
        await esperarHasta(() => porDatos(mac));
        reloj.salto += 4_000;
        await esperarHasta(() => !porDatos(mac));
        perder.desde = null;
        // Dentro de la pausa, un saludo con WebRTC sano se sigue ignorando…
        datos.b.enviar(armarControl({ s: "s1", k: "hola", codecs: ["adpcm"], ...anuncioPropio() }));
        await pausa(80);
        expect(porDatos(mac)).toBe(false);
        // …pero si el audio de la Mac se degrada de verdad, el saludo se atiende (sin esperar a que pasen los 30 s). La directora, con
        // su WebRTC sano, puede volver a pedirle que regrese: lo que se comprueba aquí es que la Mac SÍ arrancó la voz por datos.
        const arranques = () => hitos.filter((h) => h.includes("par=a:t") && h.includes("motivo=el-otro-saluda")).length;
        const antes = arranques();
        medidas.mac.perdidaAudio = 20;
        await pausa(500);
        datos.b.enviar(armarControl({ s: "s1", k: "hola", codecs: ["adpcm"], ...anuncioPropio() }));
        await esperarHasta(() => arranques() > antes, 3000);
    });
});

/* ═════════════════ El saludo con la marca de forzado: compatible con versiones anteriores ═════════════════ */

describe("VOZ1216 · el saludo con la marca de forzado", () => {
    it("`leerControl` conserva `forz` solo en el saludo y solo con un nombre de carril válido", () => {
        const h = leerControl(armarControl({ s: "s1", k: "hola", codecs: ["opus"], forz: "ble-l2cap" }));
        expect(h).toMatchObject({ k: "hola", forz: "ble-l2cap" });
        expect(leerControl(JSON.stringify({ t: "voz.c", s: "s1", k: "hola", forz: "<script>" }))?.forz).toBeUndefined();
        expect(leerControl(JSON.stringify({ t: "voz.c", s: "s1", k: "ping", ts: 1, forz: "ble-l2cap" }))?.forz).toBeUndefined();
    });

    it("una versión anterior (que solo conoce los campos de siempre) lo lee entero sin romperse, y el saludo más largo cabe en 600", () => {
        const t = armarControl({ s: "3f1c2a90-5b7e-4c1d-9a8e-2b6f0c4d7e11", k: "hola", codecs: ["opus", "adpcm", "mulaw"], fmt: ["b1"], ...anuncioPropio("x".repeat(26)), forz: "ble-l2cap" });
        expect(t.length).toBeLessThanOrEqual(600);
        const antiguo = JSON.parse(t) as Record<string, unknown>;
        expect(antiguo.k).toBe("hola");
        expect(antiguo.codecs).toEqual(["opus", "adpcm", "mulaw"]);
    });
});

describe("VOZ1216 · métricas de solo el audio", () => {
    it("`extraerMetricasAudio` ignora el vídeo: sus paquetes perdidos y su jitter no cuentan para la voz", () => {
        const m = extraerMetricasAudio([
            { type: "inbound-rtp", kind: "audio", packetsLost: 1, packetsReceived: 99, jitter: 0.012 },
            { type: "inbound-rtp", kind: "video", packetsLost: 300, packetsReceived: 700, jitter: 0.4 },
            { type: "candidate-pair", currentRoundTripTime: 0.01 },
        ]);
        expect(m).toEqual({ perdidos: 1, recibidos: 99, jitterMs: 12 });
        expect(extraerMetricasAudio([{ type: "inbound-rtp", kind: "video", packetsLost: 5, packetsReceived: 5 }])).toEqual({ perdidos: 0, recibidos: 0, jitterMs: null });
    });
});
