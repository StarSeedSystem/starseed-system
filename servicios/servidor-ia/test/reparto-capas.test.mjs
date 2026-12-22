import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { argumentos, capasDeGguf, memoriaPrestable, repartirCapas } from "../src/reparto-capas.mjs";

const u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32LE(n); return b; };
const u64 = (n) => { const b = Buffer.alloc(8); b.writeBigUInt64LE(BigInt(n)); return b; };
const txt = (s) => Buffer.concat([u64(Buffer.byteLength(s)), Buffer.from(s)]);
/** Cabecera GGUF con un texto y una lista delante, como en los archivos reales. */
const gguf = (capas) =>
    Buffer.concat([
        Buffer.from("GGUF"), u32(3), u64(0), u64(3),
        txt("general.architecture"), u32(8), txt("qwen3"),
        txt("general.tags"), u32(9), u32(8), u64(2), txt("a"), txt("bc"),
        txt("qwen3.block_count"), u32(4), u32(capas),
    ]);

test("lee las capas de la cabecera y no se fía de un archivo cortado o ajeno", () => {
    assert.equal(capasDeGguf(gguf(28)), 28);
    assert.equal(capasDeGguf(gguf(28).subarray(0, 70)), null);
    assert.equal(capasDeGguf(Buffer.alloc(64)), null);
});

test("si cabe aquí no usa a nadie; si no, el principal se queda todas las que puede", () => {
    const base = { capas: 28, modeloGb: 4, ayudantes: [{ id: "chico", libreGb: 2 }, { id: "grande", libreGb: 6 }] };
    assert.deepEqual(repartirCapas({ ...base, principalLibreGb: 8 }), { propias: 29, partes: [] });
    const r = repartirCapas({ ...base, principalLibreGb: 3 });
    assert.deepEqual(r.partes.map((p) => p.id), ["grande"]);
    assert.equal(r.propias + r.partes[0].capas, 29);
    // Nadie recibe más de lo que presta.
    assert.ok((r.propias * 4 * 1.1) / 29 + 0.4 <= memoriaPrestable(3));
    assert.match(repartirCapas({ ...base, modeloGb: 40, principalLibreGb: 3 }).error, /faltan [\d.]+ GB/);
});

test("sin GPU las capas propias no se descargan; con GPU entran al final del reparto; siempre en el bucle local", () => {
    const o = { archivo: "/m.gguf", reparto: { propias: 11, partes: [{ id: "a", capas: 10 }, { id: "b", capas: 8 }] }, puertos: { a: 50152, b: 50153 } };
    const de = (args, clave) => args[args.indexOf(clave) + 1];
    const cpu = argumentos(o);
    assert.equal(de(cpu, "--gpu-layers"), "18");
    assert.equal(de(cpu, "--tensor-split"), "10,8");
    assert.equal(de(cpu, "--rpc"), "127.0.0.1:50152,127.0.0.1:50153");
    assert.equal(de(cpu, "--host"), "127.0.0.1");
    const gpu = argumentos({ ...o, principalConGpu: true });
    assert.equal(de(gpu, "--gpu-layers"), "29");
    assert.equal(de(gpu, "--tensor-split"), "10,8,11");
    assert.ok(!argumentos({ ...o, reparto: { propias: 29, partes: [] } }).includes("--rpc"));
});

test("el arrancador mide por SSH, sigue sin el nodo que no contesta y no acepta opciones como nodo", () => {
    const dir = mkdtempSync(join(tmpdir(), "repartir-"));
    const modelo = join(dir, "m.gguf");
    writeFileSync(modelo, gguf(28));
    writeFileSync(join(dir, "ssh"), '#!/bin/sh\ncase "$*" in *apagado*) exit 255 ;; *) echo 64 ;; esac\n');
    chmodSync(join(dir, "ssh"), 0o755);
    const correr = (...args) =>
        spawnSync(process.execPath, [fileURLToPath(new URL("../bin/repartir.mjs", import.meta.url)), modelo, "--ver", ...args], { encoding: "utf8", env: { ...process.env, PATH: `${dir}:${process.env.PATH}` } });
    const r = correr("--ayudante", "taller", "--ayudante", "apagado", "--reservar", "9999");
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /taller \(64\.0 GB libres\): 29/);
    assert.match(r.stderr, /apagado no contesta/);
    assert.equal(correr("--ayudante=-oProxyCommand=x").status, 1);
});
