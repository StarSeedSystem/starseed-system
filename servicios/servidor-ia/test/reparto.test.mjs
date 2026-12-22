import assert from "node:assert/strict";
import { test } from "node:test";

import { crearApp, elegirConjunto, ordenarDestinos, tamanoDeNombre, validarPares } from "../src/app.mjs";

const MOTORES = [{ id: "ollama", nombre: "Ollama", base: "http://o/v1" }];
const PARES = [
    { id: "maggabox", nombre: "Maggabox", base: "http://m/v1", token: "t0k" },
    { id: "vecino", nombre: "Vecino", base: "http://v/v1", publico: true },
];
const J = (x, status = 200) => new Response(JSON.stringify(x), { status, headers: { "content-type": "application/json" } });
const dice = (t) => J({ choices: [{ message: { content: t } }] });

function red(chat) {
    const llamadas = [];
    const f = async (url, init = {}) => {
        llamadas.push({ url, init, cuerpo: init.body ? JSON.parse(init.body) : null });
        if (url === "http://o/v1/models") return J({ data: [{ id: "qwen3:4b" }, { id: "nomic-embed-text" }] });
        if (url === "http://m/v1/models") return J({ data: [{ id: "ollama/qwen3:4b" }, { id: "llama-cpp/gemma-4-12b" }, { id: "starseed/auto" }] });
        if (url === "http://v/v1/models") return J({ data: [{ id: "ollama/mistral-24b" }] });
        return chat(url, init, llamadas);
    };
    return Object.assign(f, { llamadas });
}
const pedir = (app, cuerpo, headers = {}) =>
    app.request("/v1/chat/completions", { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify({ messages: [{ role: "user", content: "hola" }], ...cuerpo }) });
const chats = (f) => f.llamadas.filter((l) => l.url.endsWith("/chat/completions"));

test("lee el tamaño del nombre y elige familias distintas sin modelos que no conversan", () => {
    assert.equal(tamanoDeNombre("ollama/qwen3:4b"), 4);
    assert.equal(tamanoDeNombre("qwen3.6-35b-a3b"), 35);
    assert.equal(tamanoDeNombre("bitnet"), 0);
    const cat = ["o/qwen3-4b", "o/qwen3-8b", "o/gemma-4-12b", "o/nomic-embed-30b"].map((id) => ({ id, owned_by: "o" }));
    assert.deepEqual(elegirConjunto(cat).map((m) => m.id), ["o/gemma-4-12b", "o/qwen3-8b"]);
});

test("los pares mal escritos o con el id de un motor se ignoran", () => {
    assert.deepEqual(validarPares([{ id: "ollama", base: "http://x/v1" }, { id: "a", base: "file:///x" }, { id: "b" }, { id: "c", base: "http://c/v1" }, { id: "c", base: "http://d/v1" }]).map((p) => p.base), ["http://c/v1"]);
    assert.deepEqual(validarPares("no"), []);
});

test("el mismo modelo en dos nodos: va al menos ocupado y, a igualdad, a esta máquina", () => {
    const cat = [{ id: "ollama/q-4b", owned_by: "ollama" }, { id: "maggabox/ollama/q-4b", owned_by: "maggabox", par: true }];
    assert.equal(ordenarDestinos(cat, "maggabox/ollama/q-4b")[0].owned_by, "ollama");
    assert.equal(ordenarDestinos(cat, "ollama/q-4b", { ollama: 1 })[0].owned_by, "maggabox");
});

test("auto usa el más capaz de lo propio, con su token, y nunca un nodo ajeno sin permiso", async () => {
    const f = red(() => dice("ok"));
    const app = crearApp({ motores: MOTORES, pares: PARES, fetchImpl: f });
    const r = await pedir(app, { model: "starseed/auto" });
    assert.equal(r.headers.get("x-starseed-modelo"), "maggabox/llama-cpp/gemma-4-12b");
    await r.text();
    assert.equal(chats(f)[0].cuerpo.model, "llama-cpp/gemma-4-12b");
    assert.equal(chats(f)[0].init.headers.Authorization, "Bearer t0k");
    assert.equal(chats(f)[0].init.headers["x-starseed-salto"], "1");
    const ids = (await (await app.request("/v1/models")).json()).data.map((m) => m.id);
    assert.ok(!ids.some((i) => i.startsWith("vecino/")));
    assert.ok(ids.includes("starseed/auto") && ids.includes("starseed/conjunto"));
    assert.equal((await pedir(app, { model: "vecino/ollama/mistral-24b" })).status, 404);
    const publica = await pedir(app, { model: "starseed/auto" }, { "X-StarSeed-Ambito": "publica" });
    assert.equal(publica.headers.get("x-starseed-modelo"), "vecino/ollama/mistral-24b");
    await publica.text();
});

test("una solicitud que ya saltó de nodo no vuelve a salir", async () => {
    const f = red(() => dice("ok"));
    const r = await pedir(crearApp({ motores: MOTORES, pares: PARES, fetchImpl: f }), { model: "starseed/auto" }, { "X-StarSeed-Salto": "1" });
    assert.equal(r.headers.get("x-starseed-modelo"), "ollama/qwen3:4b");
});

test("si un nodo cae sigue otro; un error de la propia solicitud no se repite", async () => {
    const f = red((url) => (url.startsWith("http://m/") ? J({}, 503) : dice("de aquí")));
    const app = crearApp({ motores: MOTORES, pares: PARES, fetchImpl: f });
    const r = await pedir(app, { model: "starseed/auto" });
    assert.equal((await r.json()).choices[0].message.content, "de aquí");
    const g = red(() => J({ error: { message: "mal" } }, 400));
    assert.equal((await pedir(crearApp({ motores: MOTORES, pares: PARES, fetchImpl: g }), { model: "starseed/auto" })).status, 400);
    assert.equal(chats(g).length, 1);
});

test("dos solicitudes a la vez se reparten y la carga se suelta al terminar", async () => {
    const f = red(() => dice("ok"));
    const app = crearApp({ motores: MOTORES, pares: PARES, fetchImpl: f });
    const a = await pedir(app, { model: "ollama/qwen3:4b" }); // sin leer: sigue en marcha
    const b = await pedir(app, { model: "ollama/qwen3:4b" });
    assert.equal(a.headers.get("x-starseed-modelo"), "ollama/qwen3:4b");
    assert.equal(b.headers.get("x-starseed-modelo"), "maggabox/ollama/qwen3:4b");
    await Promise.all([a.text(), b.text()]);
    const m = (await (await app.request("/motores")).json()).motores;
    assert.ok(m.every((x) => x.en_marcha === 0));
});

test("conjunto: contestan varios y uno une; con uno solo sano contesta ese", async () => {
    const f = red((url, init) => dice(JSON.parse(init.body).messages.length > 1 ? "unida" : `de ${JSON.parse(init.body).model}`));
    const r = await pedir(crearApp({ motores: MOTORES, pares: PARES, fetchImpl: f }), { model: "starseed/conjunto" });
    assert.equal((await r.json()).choices[0].message.content, "unida");
    assert.equal(chats(f).length, 3);
    const union = chats(f)[2].cuerpo.messages.at(-1).content;
    assert.match(union, /de llama-cpp\/gemma-4-12b/);
    assert.match(union, /de (ollama\/)?qwen3:4b/);
    const g = red((url) => (url.startsWith("http://m/") ? J({}, 503) : dice("solo")));
    const r2 = await pedir(crearApp({ motores: MOTORES, pares: PARES, fetchImpl: g }), { model: "starseed/conjunto" });
    assert.equal((await r2.json()).choices[0].message.content, "solo");
});
