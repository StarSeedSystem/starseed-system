import assert from "node:assert/strict";
import { test } from "node:test";

import { crearApp } from "../src/app.mjs";
import { crearAppPublica, leerOferta, limpiarSolicitud, LIMITES } from "../src/publica.mjs";

const MOTORES = [{ id: "ollama", nombre: "Ollama", base: "http://o/v1" }];
const PARES = [{ id: "a1", base: "http://a1/v1" }];
const J = (x) => new Response(JSON.stringify(x), { headers: { "content-type": "application/json" } });

function montar({ oferta = {}, ...extra } = {}) {
    const chats = [];
    let soltar;
    const freno = new Promise((s) => (soltar = s));
    const fetchImpl = async (url, init) => {
        if (url.endsWith("/models")) return J({ data: [{ id: url.includes("a1") ? "ollama/gemma-70b" : "qwen3:4b" }] });
        chats.push({ url, cuerpo: JSON.parse(init.body) });
        if (extra.lento) await freno;
        return J({ choices: [{ message: { content: "ok" } }] });
    };
    const interna = crearApp({ token: extra.token, motores: MOTORES, pares: PARES, fetchImpl });
    const app = crearAppPublica({ interna, token: extra.token, oferta: leerOferta({ activo: true, ...oferta }), uso: extra.uso, ahora: extra.ahora });
    const pedir = (cuerpo = {}) => app.request("/v1/chat/completions", { method: "POST", body: JSON.stringify({ messages: [{ role: "user", content: "hola" }], ...cuerpo }) });
    return { app, interna, pedir, chats, soltar: () => soltar() };
}

test("apagada salvo que el dueño diga activo: true, y con límites dentro de su techo", () => {
    assert.equal(leerOferta(null).activo, false);
    assert.equal(leerOferta({ activo: "sí" }).activo, false);
    assert.deepEqual(leerOferta({ activo: true, solicitudesDia: -1, maxTokens: 1e9 }), { activo: true, solicitudesDia: LIMITES.solicitudesDia, maxTokens: 4096, maxEntradaKb: LIMITES.maxEntradaKb });
});

test("solo pasa texto: ni herramientas, ni modelo elegido, ni campos del motor", () => {
    assert.deepEqual(limpiarSolicitud({ model: "a1/x", tools: [{}], max_tokens: 9999, messages: [{ role: "user", content: "a", name: "z" }] }, 512), {
        model: "starseed/auto", messages: [{ role: "user", content: "a" }], max_tokens: 512, stream: false,
    });
    assert.equal(limpiarSolicitud({ messages: [{ role: "tool", content: "a" }] }, 512), null);
    assert.equal(limpiarSolicitud({ messages: [{ role: "user", content: [{ type: "image_url" }] }] }, 512), null);
    assert.equal(limpiarSolicitud(null, 512), null);
});

test("contesta esta máquina aunque otro nodo tuyo tenga un modelo mejor, y no enseña el catálogo", async () => {
    const { app, pedir, chats } = montar({ token: "t0k" });
    const r = await pedir({ model: "a1/ollama/gemma-70b" });
    assert.equal(r.status, 200);
    assert.equal(r.headers.get("x-starseed-modelo"), null);
    await r.text();
    assert.deepEqual(chats.map((c) => c.url), ["http://o/v1/chat/completions"]);
    assert.equal((await app.request("/v1/models")).status, 404);
    assert.equal((await app.request("/motores")).status, 404);
});

test("tope del día, que se renueva al día siguiente", async () => {
    let dia = "2026-12-22T10:00:00Z";
    const { pedir } = montar({ oferta: { solicitudesDia: 1 }, ahora: () => new Date(dia) });
    await (await pedir()).text();
    const r = await pedir();
    assert.equal(r.status, 429);
    assert.equal((await r.json()).error.code, "cupo_del_dia");
    dia = "2026-12-23T00:00:01Z";
    assert.equal((await pedir()).status, 200);
});

test("una cada vez, y cede si el dueño está usando la IA", async () => {
    const m = montar({ lento: true });
    const primera = m.interna.request("/v1/chat/completions", { method: "POST", body: JSON.stringify({ model: "ollama/qwen3:4b", messages: [] }) });
    while (!m.interna.enMarcha()) await new Promise((s) => setTimeout(s, 1));
    assert.equal((await m.pedir()).status, 429);
    assert.equal((await (await m.app.request("/salud")).json()).libre, false);
    m.soltar();
    await (await primera).text();
    const r = await m.pedir();
    assert.equal(r.status, 200);
    await r.text();
    await new Promise((s) => setTimeout(s, 5));
    assert.equal((await (await m.app.request("/salud")).json()).libre, true);
});

test("una solicitud enorme no entra", async () => {
    const { pedir, chats } = montar({ oferta: { maxEntradaKb: 1 } });
    const r = await pedir({ messages: [{ role: "user", content: "x".repeat(4096) }] });
    assert.equal(r.status, 413);
    assert.equal(chats.length, 0);
});
