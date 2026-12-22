import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import { cuidarMotor, losQueCaben } from "../src/motor-propio.mjs";

test("solo los GGUF enteros que caben en la memoria del nodo", () => {
    const lista = [{ nombre: "b.gguf", bytes: 50 }, { nombre: "a.gguf", bytes: 60 }, { nombre: "grande.gguf", bytes: 61 }, { nombre: "x-00001-of-00003.gguf", bytes: 5 }, { nombre: "nota.txt", bytes: 5 }, { nombre: "con espacio.gguf", bytes: 5 }];
    assert.deepEqual(losQueCaben(lista, 100), ["a.gguf", "b.gguf"]);
});

test("arranca al llegar un modelo, se rehace si cambian, revive si muere y se apaga sin modelos", () => {
    const casa = mkdtempSync(join(tmpdir(), "motor-"));
    const hijos = [];
    const arrancar = (bin, carpeta) => {
        const h = Object.assign(new EventEmitter(), { ve: readdirSync(carpeta), muerto: false });
        h.kill = () => (h.muerto = true);
        hijos.push(h);
        return h;
    };
    const m = cuidarMotor(casa, { arrancar, memoria: 1000 });
    try {
        assert.equal(hijos.length, 0);
        const modelos = join(casa, ".starseed/motores-ia/modelos");
        mkdirSync(modelos, { recursive: true });
        writeFileSync(join(modelos, "uno.gguf"), "x");
        m.revisar();
        assert.equal(hijos.length, 0, "sin llama.cpp no hay motor");
        mkdirSync(join(casa, ".local/bin"), { recursive: true });
        writeFileSync(join(casa, ".local/bin/llama-server"), "");
        m.revisar();
        m.revisar();
        assert.deepEqual(hijos.map((h) => h.ve), [["uno.gguf"]]);
        writeFileSync(join(modelos, "dos.gguf"), "x");
        writeFileSync(join(modelos, "enorme.gguf"), "x".repeat(900));
        m.revisar();
        assert.ok(hijos[0].muerto);
        assert.deepEqual(hijos[1].ve, ["dos.gguf", "uno.gguf"]);
        hijos[1].emit("exit");
        m.revisar();
        assert.equal(hijos.length, 3);
        rmSync(modelos, { recursive: true });
        m.revisar();
        assert.ok(hijos[2].muerto);
    } finally {
        m.parar();
        rmSync(casa, { recursive: true });
    }
});
