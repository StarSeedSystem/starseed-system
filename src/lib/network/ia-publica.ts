"use client";

/**
 * ia-publica — preguntar a la IA que ofrecen otras personas con cuenta de StarSeed, y ofrecer la de este nodo
 * (REP1222B · `architecture/reparto-modelos-malla-1222.md` §3 y §4).
 *
 * Supabase solo presenta a las dos partes (funciones `ia_publica_*`, que exigen haber iniciado sesión y ponen el
 * tope por persona). La pregunta y la respuesta van por un canal WebRTC directo y cifrado. El nodo contesta con su
 * puerta pública (`servicios/servidor-ia/src/publica.mjs`), que pone sus propios límites.
 *
 * Quien atiende puede leer la pregunta, y al ser directo cada aparato ve la dirección de internet del otro: por eso
 * nada de esto entra solo en el enrutador de Astraura. Se usa cuando la persona lo pide.
 */
import { obtenerIceServidores } from "@/lib/llamadas/ice";
import { createClient } from "@/utils/supabase/client";

export const PUERTA_PUBLICA = "http://127.0.0.1:4482";
/** Se guarda en este aparato: el nodo que se ofrece es este, no la cuenta. */
const CLAVE_OFRECER = "starseed.ia-publica.ofrecer.v1";
export const EVENTO_OFRECER = "starseed:ia-publica-ofrecer";
/** El nodo deja de contar a los 6 minutos sin decir nada. */
const LATIDO_MS = 4 * 60_000;
const ESPERA_ICE_MS = 3_000;
const ESPERA_CANAL_MS = 25_000;
const ESPERA_RESPUESTA_MS = 150_000;
const MAX_PREGUNTA = 8_000;
/** Trozos de 8.000 caracteres: por debajo del tamaño de mensaje que admite cualquier navegador. */
const TROZO = 8_000;
const MAX_A_LA_VEZ = 3;

type Rpc = (fn: string, args: Record<string, unknown>) => Promise<unknown>;

/** Lo que cambia en las pruebas. */
export interface EntornoIaPublica {
    rpc: Rpc;
    /** Avisa al nodo de que tiene algo que recoger. */
    llamar: (nodo: string) => Promise<void>;
    /** Escucha esos avisos. Devuelve cómo dejar de escuchar. */
    escuchar: (nodo: string, alLlamar: () => void) => () => void;
    conexion: () => Promise<RTCPeerConnection>;
    puerta: typeof fetch;
}

type Mensaje = { t: "trozo"; texto: string } | { t: "fin" } | { t: "error"; mensaje: string };

const canalDe = (nodo: string) => `ia-publica:${nodo}`;

export function entornoReal(): EntornoIaPublica {
    const sb = createClient();
    return {
        rpc: async (fn, args) => {
            const { data, error } = await sb.rpc(fn, args);
            if (error) throw new Error(error.message);
            return data;
        },
        llamar: async (nodo) => {
            const canal = sb.channel(canalDe(nodo));
            try {
                await new Promise<void>((si, no) => {
                    const t = setTimeout(() => no(new Error("sin tiempo real")), 8_000);
                    canal.subscribe((estado) => {
                        if (estado !== "SUBSCRIBED") return;
                        clearTimeout(t);
                        si();
                    });
                });
                await canal.send({ type: "broadcast", event: "llamar", payload: {} });
            } finally {
                void sb.removeChannel(canal);
            }
        },
        escuchar: (nodo, alLlamar) => {
            const canal = sb.channel(canalDe(nodo)).on("broadcast", { event: "llamar" }, alLlamar).subscribe();
            return () => void sb.removeChannel(canal);
        },
        conexion: async () => new RTCPeerConnection({ iceServers: (await obtenerIceServidores()).iceServers }),
        puerta: (...a) => fetch(...a),
    };
}

const esperar = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** La descripción con todas sus direcciones dentro: así bastan un viaje de ida y uno de vuelta. */
async function descripcionCompleta(pc: RTCPeerConnection, d: RTCSessionDescriptionInit): Promise<string> {
    await pc.setLocalDescription(d);
    if (pc.iceGatheringState !== "complete") {
        await Promise.race([
            new Promise<void>((si) => pc.addEventListener("icegatheringstatechange", () => pc.iceGatheringState === "complete" && si())),
            esperar(ESPERA_ICE_MS),
        ]);
    }
    return JSON.stringify(pc.localDescription);
}

function leerMensaje(crudo: unknown): Mensaje | null {
    try {
        const m = JSON.parse(String(crudo)) as Mensaje;
        if (m?.t === "fin" || (m?.t === "trozo" && typeof m.texto === "string") || (m?.t === "error" && typeof m.mensaje === "string")) return m;
    } catch {
        /* no es del protocolo */
    }
    return null;
}

/* ───────── Preguntar ───────── */

function mensajeDeError(e: unknown): Error {
    const t = e instanceof Error ? e.message : String(e);
    if (/iniciar sesión|JWT|permission denied/i.test(t)) return new Error(SIN_SESION);
    if (/cupo del día/i.test(t)) return new Error("Ya usaste tus 40 preguntas de hoy a la IA pública.");
    if (/could not find the function|does not exist|schema cache/i.test(t)) return new Error(SIN_ACTIVAR);
    return e instanceof Error ? e : new Error(t);
}

const SIN_ACTIVAR = "La IA pública todavía no está activada.";
const SIN_SESION = "Inicia sesión para usar la IA pública.";

/** Una pregunta suelta a un nodo que se ofrece. `onTexto` recibe la respuesta según llega. */
export async function preguntarIaPublica(pregunta: string, opts: { onTexto?: (t: string) => void; signal?: AbortSignal; entorno?: EntornoIaPublica } = {}): Promise<string> {
    const texto = pregunta.trim();
    if (!texto) throw new Error("Escribe una pregunta.");
    if (texto.length > MAX_PREGUNTA) throw new Error("La pregunta es demasiado larga para un nodo público.");
    const e = opts.entorno ?? entornoReal();
    const pc = await e.conexion();
    try {
        const canal = pc.createDataChannel("ia");
        const final = respuestaDe(canal, pc, texto, opts.onTexto, opts.signal);
        final.catch(() => {}); // si falla la presentación, ese error manda
        const oferta = await descripcionCompleta(pc, await pc.createOffer());
        const [sesion] = ((await e.rpc("ia_publica_pedir", { p_oferta: oferta })) ?? []) as { sesion: string; nodo: string }[];
        if (!sesion) throw new Error("Ahora mismo nadie ofrece su IA. Prueba más tarde.");
        await e.llamar(sesion.nodo);
        const limite = Date.now() + ESPERA_CANAL_MS;
        let respuesta: string | null = null;
        while (!respuesta) {
            if (opts.signal?.aborted) throw new DOMException("Cancelado.", "AbortError");
            if (Date.now() > limite) throw new Error("El nodo que se ofrecía no contesta. Prueba otra vez.");
            await esperar(1_000);
            respuesta = (await e.rpc("ia_publica_leer", { p_sesion: sesion.sesion })) as string | null;
        }
        await pc.setRemoteDescription(JSON.parse(respuesta) as RTCSessionDescriptionInit);
        return await final;
    } catch (err) {
        throw mensajeDeError(err);
    } finally {
        pc.close();
    }
}

function respuestaDe(canal: RTCDataChannel, pc: RTCPeerConnection, texto: string, onTexto?: (t: string) => void, signal?: AbortSignal): Promise<string> {
    return new Promise((si, no) => {
        let todo = "";
        const reloj = setTimeout(() => no(new Error("El nodo tardó demasiado en contestar.")), ESPERA_CANAL_MS + ESPERA_RESPUESTA_MS);
        const fallar = (m: string) => {
            clearTimeout(reloj);
            no(new Error(m));
        };
        signal?.addEventListener("abort", () => (clearTimeout(reloj), no(new DOMException("Cancelado.", "AbortError"))), { once: true });
        canal.onopen = () => canal.send(JSON.stringify({ t: "pregunta", texto }));
        canal.onclose = () => fallar("El nodo se desconectó antes de terminar.");
        pc.onconnectionstatechange = () => pc.connectionState === "failed" && fallar("No se pudo abrir un camino directo con ese nodo.");
        canal.onmessage = (ev) => {
            const m = leerMensaje(ev.data);
            if (m?.t === "trozo") {
                todo += m.texto;
                onTexto?.(m.texto);
            } else if (m?.t === "error") fallar(m.mensaje);
            else if (m?.t === "fin") {
                clearTimeout(reloj);
                si(todo);
            }
        };
    });
}

/* ───────── Ofrecer ───────── */

export type EstadoOferta = "apagada" | "conectando" | "ofreciendo" | "sin-puerta" | "sin-sesion" | "sin-activar";
let estado: EstadoOferta = "apagada";
const EVENTO_ESTADO = "starseed:ia-publica-estado";
export const estadoOferta = (): EstadoOferta => estado;
export function suscribirEstadoOferta(cb: () => void): () => void {
    window.addEventListener(EVENTO_ESTADO, cb);
    return () => window.removeEventListener(EVENTO_ESTADO, cb);
}
function ponerEstado(e: EstadoOferta) {
    if (e === estado) return;
    estado = e;
    window.dispatchEvent(new Event(EVENTO_ESTADO));
}

export function ofreceIaPublica(): boolean {
    try {
        return localStorage.getItem(CLAVE_OFRECER) === "1";
    } catch {
        return false;
    }
}

export function fijarOfrecerIaPublica(si: boolean): void {
    try {
        if (si) localStorage.setItem(CLAVE_OFRECER, "1");
        else localStorage.removeItem(CLAVE_OFRECER);
    } catch {
        /* sin almacenamiento no se ofrece nada */
    }
    window.dispatchEvent(new Event(EVENTO_OFRECER));
}

/** Contesta a UNA propuesta con la puerta pública de este nodo. */
async function atender(e: EntornoIaPublica, sesion: string, oferta: string): Promise<void> {
    const pc = await e.conexion();
    const corte = new AbortController();
    try {
        const fin = new Promise<void>((si) => {
            pc.onconnectionstatechange = () => ["failed", "closed", "disconnected"].includes(pc.connectionState) && si();
            pc.ondatachannel = ({ channel }) => {
                channel.onclose = () => si();
                let usada = false;
                channel.onmessage = (ev) => {
                    if (usada) return; // una pregunta por presentación: el tope por persona las cuenta así
                    usada = true;
                    void contestar(e, channel, ev.data, corte.signal);
                };
            };
        });
        await pc.setRemoteDescription(JSON.parse(oferta) as RTCSessionDescriptionInit);
        const respuesta = await descripcionCompleta(pc, await pc.createAnswer());
        await e.rpc("ia_publica_responder", { p_sesion: sesion, p_respuesta: respuesta });
        await Promise.race([fin, esperar(ESPERA_CANAL_MS + ESPERA_RESPUESTA_MS)]);
    } finally {
        corte.abort();
        pc.close();
    }
}

async function contestar(e: EntornoIaPublica, canal: RTCDataChannel, crudo: unknown, signal: AbortSignal): Promise<void> {
    const mandar = (m: Mensaje) => canal.readyState === "open" && canal.send(JSON.stringify(m));
    try {
        const p = JSON.parse(String(crudo)) as { t?: string; texto?: unknown };
        if (p.t !== "pregunta" || typeof p.texto !== "string" || p.texto.length > MAX_PREGUNTA) throw new Error("Pregunta no válida.");
        const r = await e.puerta(`${PUERTA_PUBLICA}/v1/chat/completions`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ messages: [{ role: "user", content: p.texto }] }),
            signal,
        });
        const j = (await r.json()) as { choices?: { message?: { content?: string } }[]; error?: { message?: string } };
        const texto = j.choices?.[0]?.message?.content;
        if (!r.ok || !texto) throw new Error(j.error?.message ?? "Este nodo no pudo contestar.");
        for (let i = 0; i < texto.length; i += TROZO) mandar({ t: "trozo", texto: texto.slice(i, i + TROZO) });
        mandar({ t: "fin" });
    } catch (err) {
        // El detalle técnico se queda aquí: fuera solo sale lo que la puerta dice para la persona.
        mandar({ t: "error", mensaje: err instanceof Error && /[.]$/.test(err.message) ? err.message : "Este nodo no contesta ahora." });
    }
}

/** Mantiene este nodo ofrecido mientras el interruptor siga puesto. Devuelve cómo pararlo. */
export function iniciarOfertaIaPublica(entorno: () => EntornoIaPublica = entornoReal): () => void {
    let soltar: (() => void) | null = null;

    const encender = (): (() => void) => {
        const e = entorno();
        let nodo: string | null = null;
        let dejar: (() => void) | null = null;
        let parado = false;
        let enCurso = 0;

        // El timbre lo puede tocar cualquiera: por mucho que suene, se mira como mucho una vez por segundo.
        let avisado: ReturnType<typeof setTimeout> | null = null;
        const timbre = () => {
            avisado ??= setTimeout(() => {
                avisado = null;
                void recoger();
            }, 1_000);
        };
        const recoger = async () => {
            if (!nodo || parado || enCurso >= MAX_A_LA_VEZ) return;
            const pendientes = ((await e.rpc("ia_publica_recoger", { p_nodo: nodo }).catch(() => null)) ?? []) as { sesion: string; oferta: string }[];
            for (const p of pendientes) {
                enCurso += 1;
                void atender(e, p.sesion, p.oferta)
                    .catch(() => {})
                    .finally(() => (enCurso -= 1));
            }
        };
        const latido = async () => {
            try {
                // Sin puerta que conteste no se ofrece: nadie debe esperar a un nodo que no puede.
                const puerta = await e.puerta(`${PUERTA_PUBLICA}/salud`, { cache: "no-store" }).catch(() => null);
                if (parado) return;
                if (!puerta?.ok) return ponerEstado("sin-puerta");
                const id = (await e.rpc("ia_publica_ofrecer", { p_aparato: aparato() })) as string;
                if (parado) return void e.rpc("ia_publica_retirar", { p_nodo: id }).catch(() => {});
                ponerEstado("ofreciendo");
                if (id === nodo) return;
                dejar?.();
                nodo = id;
                dejar = e.escuchar(id, timbre);
            } catch (err) {
                // Sin sesión o sin internet: se prueba otra vez en el próximo latido.
                const m = mensajeDeError(err).message;
                if (!parado) ponerEstado(m === SIN_SESION ? "sin-sesion" : m === SIN_ACTIVAR ? "sin-activar" : "conectando");
            }
        };
        ponerEstado("conectando");
        void latido();
        // La puerta tarda unos segundos en abrirse tras encender el interruptor.
        const pronto = setTimeout(() => void latido(), 8_000);
        const reloj = setInterval(() => void latido(), LATIDO_MS);
        return () => {
            parado = true;
            clearTimeout(pronto);
            if (avisado) clearTimeout(avisado);
            clearInterval(reloj);
            ponerEstado("apagada");
            dejar?.();
            if (nodo) void e.rpc("ia_publica_retirar", { p_nodo: nodo }).catch(() => {});
        };
    };

    const mirar = () => {
        const quiere = ofreceIaPublica();
        if (quiere && !soltar) soltar = encender();
        else if (!quiere && soltar) {
            soltar();
            soltar = null;
        }
    };
    mirar();
    window.addEventListener(EVENTO_OFRECER, mirar);
    window.addEventListener("storage", mirar);
    return () => {
        window.removeEventListener(EVENTO_OFRECER, mirar);
        window.removeEventListener("storage", mirar);
        soltar?.();
        soltar = null;
    };
}

const CLAVE_APARATO = "starseed.ia-publica.aparato.v1";
/** Nombre al azar de este navegador: solo sirve para no contarlo dos veces. */
function aparato(): string {
    let id = localStorage.getItem(CLAVE_APARATO);
    if (!id) {
        id = crypto.randomUUID();
        localStorage.setItem(CLAVE_APARATO, id);
    }
    return id;
}
