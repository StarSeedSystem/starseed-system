import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";

import { crearApp } from "../src/app.mjs";
import { buscarVecinos, ESPERA_MAX_MS, ESPERA_MIN_MS, esperaTras, nodosDeSsh, PUERTO_TUNELES } from "../src/vecinos.mjs";

test("solo entran los nodos starseed-* de la configuración de SSH", () => {
    const conf = "Host starseed-a1 otro\n  HostName 1.2.3.4\nHost *\nHost starseed-*\n  host starseed-maggabox\nHost starseed-a1\nHost github.com\nHost -oProxyCommand=x";
    assert.deepEqual(nodosDeSsh(conf), ["starseed-a1", "starseed-maggabox"]);
    assert.deepEqual(nodosDeSsh(undefined), []);
});

test("la espera crece y tiene techo", () => {
    assert.equal(esperaTras(1), ESPERA_MIN_MS);
    assert.equal(esperaTras(2), ESPERA_MIN_MS * 2);
    assert.equal(esperaTras(50), ESPERA_MAX_MS);
});

function banco() {
    const hijos = [];
    let sano = false;
    let reloj = 1_000_000;
    const abrir = (nodo, puerto) => {
        const h = Object.assign(new EventEmitter(), { nodo, puerto, muerto: false });
        h.kill = () => { h.muerto = true; h.emit("exit"); };
        hijos.push(h);
        return h;
    };
    const fetchImpl = async (url) => {
        if (!sano) throw new Error("sin red");
        if (url.endsWith("/salud")) return new Response(JSON.stringify({ servicio: "servidor-ia" }));
        return new Response(JSON.stringify({ data: [{ id: "ollama/qwen3:4b" }] }));
    };
    return { hijos, abrir, fetchImpl, ahora: () => reloj, sanar: (v) => (sano = v), pasar: (ms) => (reloj += ms) };
}

test("un nodo entra cuando contesta, sale cuando se cae y se reintenta con calma", async () => {
    const b = banco();
    const v = buscarVecinos(["starseed-a1"], { ...b, revisionMs: 30_000 });
    try {
        assert.equal(b.hijos.length, 1);
        assert.deepEqual(v.pares(), []);
        b.sanar(true);
        await v.vuelta();
        assert.deepEqual(v.pares(), [{ id: "a1", nombre: "A1", base: `http://127.0.0.1:${PUERTO_TUNELES}/v1` }]);
        const app = crearApp({ motores: [], pares: v.pares, fetchImpl: b.fetchImpl });
        assert.ok((await (await app.request("/v1/models")).json()).data.some((m) => m.id === "a1/ollama/qwen3:4b"));

        b.hijos[0].emit("exit");
        assert.deepEqual(v.pares(), []);
        await v.vuelta();
        assert.equal(b.hijos.length, 1, "no insiste enseguida");
        b.pasar(ESPERA_MIN_MS);
        await v.vuelta();
        assert.equal(b.hijos.length, 2);
    } finally {
        v.parar();
    }
    assert.ok(b.hijos[1].muerto);
});

test("si el 4480 del nodo es de otro programa, entra por el segundo puerto", async () => {
    const b = banco();
    const fetchImpl = async (url) => (url.includes(`:${PUERTO_TUNELES + 3}/`) ? new Response(JSON.stringify({ servicio: "servidor-ia" })) : new Response("{}", { status: 404 }));
    const v = buscarVecinos(["starseed-a1", "starseed-b2"], { ...b, fetchImpl, revisionMs: 30_000 });
    try {
        await v.vuelta();
        assert.deepEqual(v.pares(), [{ id: "b2", nombre: "B2", base: `http://127.0.0.1:${PUERTO_TUNELES + 3}/v1` }]);
    } finally {
        v.parar();
    }
});

test("un nodo sin servidor-ia no deja el túnel abierto", async () => {
    const b = banco();
    const v = buscarVecinos(["starseed-a1"], { ...b, revisionMs: 30_000 });
    try {
        await v.vuelta();
        assert.equal(b.hijos[0].muerto, false, "le da tiempo a abrirse");
        b.pasar(30_000);
        await v.vuelta();
        assert.ok(b.hijos[0].muerto);
        assert.equal(v.estado()[0].vivo, false);
    } finally {
        v.parar();
    }
});
