import assert from "node:assert/strict";
import { test } from "node:test";

import { crearApp, elegirConjunto, esLiberado, ordenarDestinos, sinRazonar } from "../src/app.mjs";
import { crearAppPublica, leerOferta } from "../src/publica.mjs";

const J = (x, status = 200) => new Response(JSON.stringify(x), { status, headers: { "content-type": "application/json" } });
const cat = (...ids) => ids.map((id) => ({ id: `o/${id}`, owned_by: "o" }));
const orden = (ids, pedido, prefiere) => ordenarDestinos(cat(...ids), pedido, {}, new Set(), prefiere).map((m) => m.id.slice(2));
const LIB = "huihui_ai/qwen3.5-abliterated:4B";

function montar(ids, { contesta = () => J({ choices: [{ message: { content: "ok" } }] }), ...extra } = {}) {
    const usados = [];
    const fetchImpl = async (url, init) => {
        if (url.endsWith("/models")) return J({ data: ids.map((id) => ({ id })) });
        const cuerpo = JSON.parse(init.body);
        usados.push(cuerpo.model);
        return contesta(cuerpo);
    };
    const app = crearApp({ motores: [{ id: "o", nombre: "Ollama", base: "http://o/v1" }], fetchImpl, ...extra });
    const pedir = (cuerpo, headers = {}, a = app) => a.request("/v1/chat/completions", { method: "POST", headers, body: JSON.stringify({ messages: [{ role: "user", content: "hola" }], ...cuerpo }) });
    return { app, pedir, usados };
}

test("reconoce una versión liberada por su nombre", () => {
    for (const id of [LIB, "Qwen4-35B-A3B-Uncensored", "gpt-oss-20b-heretic", "Huihui-Qwen3.5-4B-abliterated.Q4_K_M"]) assert.equal(esLiberado(id), true, id);
    for (const id of ["qwen3.5:4b", "bitnet-b1.58-2B-4T", "ternary-bonsai-4b", ""]) assert.equal(esLiberado(id), false, id);
});

test("auto prefiere la liberada entre parecidas, no frente a una mucho mayor, y se puede apagar", () => {
    assert.deepEqual(orden(["qwen3.5:4b", LIB, "gemma4:7b"], "starseed/auto", true), [LIB, "gemma4:7b", "qwen3.5:4b"]);
    assert.equal(orden(["gpt-oss:20b", LIB], "starseed/auto", true)[0], "gpt-oss:20b");
    assert.deepEqual(orden(["qwen3.5:4b", LIB, "gemma4:7b"], "starseed/auto", false)[0], "gemma4:7b");
});

test("ligero empieza por el más pequeño que conversa: BitNet y Bonsai antes que los grandes", () => {
    assert.equal(orden(["qwen3.5:4b", "/m/BitNet-b1.58-2B-4T/ggml-model-i2_s.gguf"], "starseed/ligero", false)[0], "/m/BitNet-b1.58-2B-4T/ggml-model-i2_s.gguf");
    assert.deepEqual(orden(["gpt-oss:20b", "qwen2.5:0.5b", "ternary-bonsai-4b", "bitnet-b1.58-2B-4T"], "starseed/ligero", true), ["bitnet-b1.58-2B-4T", "ternary-bonsai-4b", "gpt-oss:20b", "qwen2.5:0.5b"]);
    assert.deepEqual(orden([LIB, "bitnet-b1.58-2B-4T"], "starseed/ligero", true), ["bitnet-b1.58-2B-4T", LIB]);
});

test("ligero contesta sin razonar antes; auto y LM Studio quedan como estaban", async () => {
    const vistos = [];
    const m = montar(["qwen3.5:4b"], { contesta: (c) => (vistos.push(c), J({ choices: [] })) });
    await m.pedir({ model: "starseed/ligero" });
    await m.pedir({ model: "starseed/ligero", reasoning_effort: "high" });
    await m.pedir({ model: "starseed/auto" });
    assert.deepEqual(vistos.map((c) => c.reasoning_effort), ["none", "high", undefined]);
    assert.equal(vistos[0].chat_template_kwargs.enable_thinking, false);
    assert.equal(sinRazonar({ model: "starseed/ligero" }, { id: "a1/lmstudio/x-4b" }).reasoning_effort, undefined);
});

test("el conjunto no junta un modelo con su propia versión liberada", () => {
    assert.deepEqual(elegirConjunto(cat("qwen3.5:4b", "Huihui-Qwen3.5-4B-abliterated.Q4_K_M", "gemma4:4b"), 3, true).map((m) => m.id.slice(2)), ["Huihui-Qwen3.5-4B-abliterated.Q4_K_M", "gemma4:4b"]);
});

test("si la liberada no sabe usar herramientas, contesta la oficial", async () => {
    const m = montar([LIB, "qwen3.5:4b"], { contesta: (c) => (c.model === LIB && c.tools ? J({ error: { message: "does not support tools" } }, 400) : J({ choices: [] })) });
    assert.equal((await m.pedir({ model: "starseed/auto", tools: [{}] })).status, 200);
    assert.deepEqual(m.usados, [LIB, "qwen3.5:4b"]);
});

test("la IA pública solo usa oficiales, aunque el dueño prefiera las liberadas", async () => {
    const m = montar([LIB, "qwen3.5:4b"]);
    const publica = crearAppPublica({ interna: m.app, oferta: leerOferta({ activo: true }) });
    await (await m.pedir({}, {}, publica)).text();
    await (await m.pedir({ model: `o/${LIB}` }, {}, publica)).text();
    assert.deepEqual(m.usados, ["qwen3.5:4b", "qwen3.5:4b"]);
    assert.equal((await (await publica.request("/salud")).json()).libre, true);
});

test("sin ningún modelo oficial, la IA pública dice que no está libre y no contesta", async () => {
    const m = montar([LIB]);
    const publica = crearAppPublica({ interna: m.app, oferta: leerOferta({ activo: true }) });
    assert.equal((await (await publica.request("/salud")).json()).libre, false);
    assert.equal((await m.pedir({}, {}, publica)).status, 404);
    assert.equal(m.usados.length, 0);
});

test("una solicitud pública o de un grupo tampoco llega a una versión liberada", async () => {
    const m = montar([LIB, "qwen3.5:4b"]);
    for (const ambito of ["publica", "compartida"]) await (await m.pedir({ model: "starseed/auto" }, { "x-starseed-ambito": ambito })).text();
    assert.deepEqual(m.usados, ["qwen3.5:4b", "qwen3.5:4b"]);
});
