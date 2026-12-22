import assert from "node:assert/strict";
import { test } from "node:test";

import { crearApp } from "../src/app.mjs";

const pares = [{ id: "ajeno", base: "http://ajeno/v1", publico: true }, { id: "a1", base: "http://a1/v1", token: "t" }];
function montar(contestan) {
    const vistas = [];
    const app = crearApp({ motores: [], pares, laya: "http://laya/v1/systemone", fetchImpl: async (url, init) => {
        vistas.push({ url, h: init.headers });
        if (!contestan.some((x) => url.startsWith(x))) throw new Error("caída");
        return new Response('{"answers":{}}');
    } });
    return { vistas, pedir: (headers = {}) => app.request("/v1/systemone", { method: "POST", headers, body: "{}" }) };
}

test("decide la Laya de aquí y no pregunta a nadie más", async () => {
    const { vistas, pedir } = montar(["http://laya", "http://a1"]);
    assert.equal((await pedir()).headers.get("x-starseed-laya"), "esta");
    assert.equal(vistas.length, 1);
});

test("sin Laya aquí decide la de otro nodo propio, nunca la de uno ajeno", async () => {
    const { vistas, pedir } = montar(["http://a1", "http://ajeno"]);
    assert.equal((await pedir()).headers.get("x-starseed-laya"), "a1");
    assert.deepEqual(vistas.map((v) => v.url), ["http://laya/v1/systemone", "http://a1/v1/systemone"]);
    assert.equal(vistas[1].h["x-starseed-salto"], "1");
});

test("una decisión que ya viene de otro nodo no vuelve a saltar", async () => {
    const { vistas, pedir } = montar(["http://a1"]);
    assert.equal((await pedir({ "x-starseed-salto": "1" })).status, 502);
    assert.equal(vistas.length, 1);
});
