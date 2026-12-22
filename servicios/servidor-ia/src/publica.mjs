/**
 * Lo que este nodo ofrece a la capa pública (REP1222B · 2026-12-22). APAGADO de fábrica.
 *
 * Es otra puerta (127.0.0.1:4482) con menos poderes: solo conversar con los modelos de ESTA máquina,
 * una solicitud entera cada vez, con tope por día y de largo. No enseña qué modelos hay, no pasa a tus
 * otros nodos, solo contesta con modelos oficiales (nunca una versión liberada), no guarda ni registra lo que se pregunta, y cede el sitio si tú estás usando la IA.
 * Hasta aquí llegan personas con cuenta de StarSeed, por `src/lib/network/ia-publica.ts` (decisión de
 * Maggasukha, 22-12).
 */
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";

import { CABECERA_OFICIAL, MODELO_AUTO, soloDesdeStarseed } from "./app.mjs";

export const PUERTO_PUBLICO = 4482;
export const LIMITES = { solicitudesDia: 200, maxTokens: 512, maxEntradaKb: 32 };
const TECHO = { solicitudesDia: 10_000, maxTokens: 4096, maxEntradaKb: 256 };

/** Configuración del dueño, con cada límite dentro de su techo. Solo `activo: true` enciende. PURA. */
export function leerOferta(crudo) {
    const c = crudo && typeof crudo === "object" ? crudo : {};
    const n = (k) => (Number.isInteger(c[k]) && c[k] > 0 ? Math.min(c[k], TECHO[k]) : LIMITES[k]);
    return { activo: c.activo === true, solicitudesDia: n("solicitudesDia"), maxTokens: n("maxTokens"), maxEntradaKb: n("maxEntradaKb") };
}

/** Solo texto y solo los papeles de una conversación; nada de herramientas ni campos del motor. PURA. */
export function limpiarSolicitud(cuerpo, maxTokens) {
    const mensajes = Array.isArray(cuerpo?.messages) ? cuerpo.messages : [];
    const buenos = mensajes.filter((m) => ["system", "user", "assistant"].includes(m?.role) && typeof m.content === "string").map(({ role, content }) => ({ role, content }));
    if (!buenos.length || buenos.length !== mensajes.length) return null;
    const pedidos = Number.isInteger(cuerpo.max_tokens) && cuerpo.max_tokens > 0 ? cuerpo.max_tokens : maxTokens;
    return { model: MODELO_AUTO, messages: buenos, max_tokens: Math.min(pedidos, maxTokens), stream: cuerpo.stream === true };
}

/** `interna`: la app de `crearApp`. `token`: el suyo, si pide uno. `uso`: contador del día, que quien llama guarda. */
export function crearAppPublica({ interna, token = "", oferta, uso = { dia: "", hechas: 0 }, alUsar = () => {}, ahora = () => new Date() }) {
    const app = new Hono();
    let ocupada = false;
    const fallo = (c, estado, mensaje, codigo) => c.json({ error: { message: mensaje, type: "invalid_request_error", code: codigo } }, estado);
    const quedan = () => {
        const dia = ahora().toISOString().slice(0, 10);
        if (uso.dia !== dia) Object.assign(uso, { dia, hechas: 0 });
        return oferta.solicitudesDia - uso.hechas;
    };

    app.use("*", soloDesdeStarseed());
    app.get("/salud", async (c) => c.json({ ok: true, servicio: "servidor-ia-publico", libre: !ocupada && !interna.enMarcha() && quedan() > 0 && (await interna.ofreceOficial()) }));
    app.post("/v1/chat/completions", bodyLimit({ maxSize: oferta.maxEntradaKb * 1024, onError: (c) => fallo(c, 413, "La solicitud es demasiado larga para este nodo.", "muy_larga") }), async (c) => {
        // Se lee fuera del try: si pasa del tamaño, el error es de bodyLimit y debe llegar hasta él.
        const texto = await c.req.text();
        let crudo = null;
        try {
            crudo = JSON.parse(texto);
        } catch {
            /* limpiarSolicitud lo rechaza */
        }
        const cuerpo = limpiarSolicitud(crudo, oferta.maxTokens);
        if (!cuerpo) return fallo(c, 400, "Solo se admiten mensajes de texto.", "solicitud_invalida");
        if (quedan() <= 0) return fallo(c, 429, "Este nodo ya dio lo que ofrece hoy.", "cupo_del_dia");
        if (ocupada || interna.enMarcha()) return fallo(c, 429, "Este nodo está ocupado ahora.", "ocupado");
        ocupada = true;
        uso.hechas += 1;
        alUsar(uso);
        const soltar = () => (ocupada = false);
        try {
            const r = await interna.request("/v1/chat/completions", {
                method: "POST",
                // «salto»: que conteste esta máquina y no otro nodo de la cuenta.
                // Y «solo oficial»: decisión de Maggasukha (22-12), sin interruptor.
                headers: { "Content-Type": "application/json", "x-starseed-salto": "1", [CABECERA_OFICIAL]: "1", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
                body: JSON.stringify(cuerpo),
                signal: c.req.raw.signal,
            });
            if (!r.body) {
                soltar();
                return new Response(null, { status: r.status });
            }
            const [fuera, aqui] = [new TransformStream({ flush: soltar }), r.body];
            aqui.pipeTo(fuera.writable).catch(() => {}).finally(soltar);
            return new Response(fuera.readable, { status: r.status, headers: { "Content-Type": r.headers.get("content-type") || "application/json" } });
        } catch {
            soltar();
            return fallo(c, 502, "Este nodo no contesta ahora.", "motor_caido");
        }
    });
    return app;
}
