// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { estadoOferta, fijarOfrecerIaPublica, iniciarOfertaIaPublica, preguntarIaPublica, type EntornoIaPublica } from "../ia-publica";

/** Dos conexiones falsas que se encuentran por su descripción, como las de verdad. */
class Canal {
    readyState = "connecting";
    otro!: Canal;
    onopen: (() => void) | null = null;
    onclose: (() => void) | null = null;
    onmessage: ((e: { data: unknown }) => void) | null = null;
    send(data: string) {
        queueMicrotask(() => this.otro.onmessage?.({ data }));
    }
}
const porId = new Map<string, Conexion>();
class Conexion {
    id = String(porId.size);
    iceGatheringState = "complete";
    connectionState = "new";
    localDescription: unknown = null;
    canal: Canal | null = null;
    onconnectionstatechange: (() => void) | null = null;
    ondatachannel: ((e: { channel: Canal }) => void) | null = null;
    constructor() {
        porId.set(this.id, this);
    }
    createDataChannel = () => (this.canal = new Canal());
    createOffer = async () => ({ type: "offer", sdp: this.id });
    createAnswer = async () => ({ type: "answer", sdp: this.id });
    setLocalDescription = async (d: unknown) => void (this.localDescription = d);
    async setRemoteDescription(d: { type: string; sdp: string }) {
        if (d.type !== "answer") return;
        const mio = this.canal as Canal;
        const suyo = new Canal();
        [mio.otro, suyo.otro] = [suyo, mio];
        mio.readyState = suyo.readyState = "open";
        porId.get(d.sdp)?.ondatachannel?.({ channel: suyo });
        mio.onopen?.();
    }
    close() {
        if (this.canal) this.canal.otro?.onclose?.();
    }
}

function mundo(puerta: () => Promise<Response>) {
    let oferta: string | null = null;
    let respuesta: string | null = null;
    let timbre = () => {};
    const llamadas: string[] = [];
    const base: EntornoIaPublica = {
        rpc: async (fn, a) => {
            llamadas.push(fn);
            if (fn === "ia_publica_ofrecer") return "nodo-1";
            if (fn === "ia_publica_pedir") return (oferta = a.p_oferta as string), [{ sesion: "s1", nodo: "nodo-1" }];
            if (fn === "ia_publica_recoger") {
                const o = oferta;
                oferta = null;
                return o ? [{ sesion: "s1", oferta: o }] : [];
            }
            if (fn === "ia_publica_responder") respuesta = a.p_respuesta as string;
            return fn === "ia_publica_leer" ? respuesta : null;
        },
        llamar: async () => timbre(),
        escuchar: (_n, cb) => ((timbre = cb), () => (timbre = () => {})),
        conexion: async () => new Conexion() as unknown as RTCPeerConnection,
        puerta: (async (u: string) => (String(u).endsWith("/salud") ? Response.json({ ok: true }) : puerta())) as typeof fetch,
    };
    return { base, llamadas };
}

let parar = () => {};
beforeEach(() => localStorage.clear());
afterEach(() => parar());

it("una pregunta llega al nodo que se ofrece y vuelve entera, sin pasar por el servidor", async () => {
    const larga = "hola ".repeat(5_000);
    const { base, llamadas } = mundo(async () => Response.json({ choices: [{ message: { content: larga } }] }));
    const rpc = vi.spyOn(base, "rpc");
    fijarOfrecerIaPublica(true);
    parar = iniciarOfertaIaPublica(() => base);
    await vi.waitFor(() => expect(estadoOferta()).toBe("ofreciendo"));
    const trozos: string[] = [];
    expect(await preguntarIaPublica("¿secreto?", { entorno: base, onTexto: (t) => trozos.push(t) })).toBe(larga);
    expect(trozos.length).toBeGreaterThan(1);
    expect(JSON.stringify(rpc.mock.calls)).not.toMatch(/secreto|hola/);
    fijarOfrecerIaPublica(false);
    expect(estadoOferta()).toBe("apagada");
    expect(llamadas).toContain("ia_publica_retirar");
});

it("sin encender el interruptor no se ofrece nada", async () => {
    const { base, llamadas } = mundo(async () => Response.json({}));
    parar = iniciarOfertaIaPublica(() => base);
    await new Promise((r) => setTimeout(r, 20));
    expect(llamadas).toEqual([]);
});

it("si el nodo está ocupado, se dice; un fallo interno no cuenta detalles", async () => {
    for (const [cuerpo, dicho] of [
        [() => Response.json({ error: { message: "Este nodo está ocupado ahora." } }, { status: 429 }), "Este nodo está ocupado ahora."],
        [() => new Response("<html>/Users/x", { status: 502 }), "Este nodo no contesta ahora."],
    ] as const) {
        const { base } = mundo(async () => cuerpo());
        fijarOfrecerIaPublica(true);
        parar = iniciarOfertaIaPublica(() => base);
        await vi.waitFor(() => expect(estadoOferta()).toBe("ofreciendo"));
        await expect(preguntarIaPublica("hola", { entorno: base })).rejects.toThrow(dicho);
        parar();
    }
});

it("traduce los motivos por los que no se puede preguntar", async () => {
    const con = (m: string): EntornoIaPublica => ({ ...mundo(async () => Response.json({})).base, rpc: async () => Promise.reject(new Error(m)) });
    await expect(preguntarIaPublica("x", { entorno: con("cupo del día") })).rejects.toThrow("40 preguntas");
    await expect(preguntarIaPublica("x", { entorno: con("permission denied for function ia_publica_pedir") })).rejects.toThrow("Inicia sesión");
    await expect(preguntarIaPublica("x", { entorno: con("Could not find the function public.ia_publica_pedir") })).rejects.toThrow("todavía no está activada");
    await expect(preguntarIaPublica("x", { entorno: { ...con(""), rpc: async () => [] } })).rejects.toThrow("nadie ofrece");
});
