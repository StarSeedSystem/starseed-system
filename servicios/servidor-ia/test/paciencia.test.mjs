import assert from "node:assert/strict";
import { test } from "node:test";

import { crearApp } from "../src/app.mjs";

const PARES = [{ id: "lento", base: "http://lento/v1" }, { id: "agil", base: "http://agil/v1" }];

function montar(pares) {
    const pedidos = [];
    const fetchImpl = (url, { signal } = {}) => {
        const nodo = new URL(url).host;
        if (url.endsWith("/models")) return Promise.resolve(Response.json({ data: nodo === "lento" ? [{ id: "a-7b" }, { id: "b-4b" }] : [{ id: "c-1b" }] }));
        pedidos.push(nodo);
        if (nodo === "agil") return Promise.resolve(Response.json({ choices: [] }));
        return new Promise((si, no) => {
            const t = setTimeout(() => si(Response.json({ choices: [] })), 120);
            signal?.addEventListener("abort", () => (clearTimeout(t), no(signal.reason)));
        });
    };
    const app = crearApp({ motores: [], pares, fetchImpl, pacienciaMs: 30 });
    const pedir = async (model) => {
        const r = await app.request("/v1/chat/completions", { method: "POST", body: JSON.stringify({ model, messages: [] }) });
        await r.text();
        return r.headers.get("x-starseed-modelo");
    };
    return { pedir, pedidos, app };
}

test("auto no se queda esperando a un nodo lento: pasa a otro y lo recuerda", async () => {
    const m = montar(PARES);
    assert.equal(await m.pedir("starseed/auto"), "agil/c-1b");
    assert.deepEqual(m.pedidos, ["lento", "agil"], "no prueba otro modelo del mismo nodo lento");
    assert.equal(await m.pedir("starseed/auto"), "agil/c-1b");
    assert.deepEqual(m.pedidos, ["lento", "agil", "agil"]);
    assert.equal(m.app.enMarcha(), 0);
});

test("si es el único, o si se pidió ese modelo, se le espera", async () => {
    assert.equal(await montar(PARES.slice(0, 1)).pedir("starseed/auto"), "lento/a-7b");
    assert.equal(await montar(PARES).pedir("lento/a-7b"), "lento/a-7b");
});
