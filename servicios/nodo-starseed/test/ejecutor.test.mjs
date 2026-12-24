import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { separar } from "../ejecutor/docker.mjs";
import { crearEjecutor, definicion } from "../ejecutor/ejecutor.mjs";
import { reglas } from "../ejecutor/red.mjs";
import { extraerDeTar, tarDeArchivo } from "../ejecutor/tar.mjs";
import { rangoDe } from "../src/servidor.mjs";
import { ruta } from "../src/caddy.mjs";

const op = { maxVcpu: 1, maxRamMb: 1536, maxDiscoMb: 5120, slice: "starseed-nodos.slice", dirVolumenes: "/v", montaje: "/v" };
const p = { id: "a".repeat(24), imagen: "neurona", vcpu: 0.5, ramMb: 512, discoMb: 1024, internet: true, proyecto: 1001 };

test("todo contenedor sale aislado", () => {
  const h = definicion(p, op).HostConfig;
  assert.deepEqual([h.CapDrop, h.SecurityOpt, h.ReadonlyRootfs, h.Memory, h.MemorySwap, h.PidsLimit], [["ALL"], ["no-new-privileges:true"], true, 512 * 1_048_576, 512 * 1_048_576, 256]);
  assert.deepEqual(h.Mounts.map((m) => m.Source), [`/v/${p.id}`]);
  assert.equal(definicion(p, op).User, "1000:1000");
  assert.equal(definicion({ ...p, internet: false }, op).HostConfig.NetworkMode, "starseed-nodos-int");
});
test("el ejecutor no se fía de quien le pide", async () => {
  for (const malo of [{ id: "../../etc" }, { imagen: "alpine" }, { imagen: "constructor" }, { vcpu: 2 }, { ramMb: 1e6 }, { orden: 3 }, { entorno: { "A B": "x" } }]) assert.throws(() => definicion({ ...p, ...malo }, op));
  const e = crearEjecutor({ ...op, docker: { json: () => assert.fail("no debía llegar a Docker"), pedir: () => assert.fail("no debía llegar a Docker") } });
  await assert.rejects(e.parar({ id: "x/../y" }));
  await assert.rejects(e.leer({ id: p.id, ruta: "/datos/../etc/passwd" }));
  await assert.rejects(e.escribir({ id: p.id, carpeta: "/datos", nombre: "../x", base64: "" }));
  await assert.rejects(e.orden({ id: p.id, orden: "ls", carpeta: "/etc" }));
});
test("la red cierra lo privado y los datos internos de la nube", () => {
  const r = JSON.stringify(reglas());
  for (const x of ["169.254.0.0/16", "10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16", "100.64.0.0/10", "25,465,587"]) assert.ok(r.includes(x));
});
test("tar compatible con el del sistema", () => {
  const d = mkdtempSync(join(tmpdir(), "tar-")), datos = Buffer.from("señal ".repeat(300));
  writeFileSync(`${d}/x.tar`, tarDeArchivo("hola ñ.txt", datos, 1000));
  execFileSync("tar", ["xf", "x.tar", "--no-same-owner"], { cwd: d });
  assert.deepEqual(readFileSync(`${d}/hola ñ.txt`), datos);
  execFileSync("tar", ["cf", "y.tar", "--format=pax", "hola ñ.txt"], { cwd: d });
  assert.deepEqual(Buffer.from(extraerDeTar(readFileSync(`${d}/y.tar`))), datos);
});
test("piezas sueltas", () => {
  const marco = (c, t) => { const b = Buffer.alloc(8 + t.length); b[0] = c; b.writeUInt32BE(t.length, 4); b.write(t, 8); return b; };
  assert.equal(separar(Buffer.concat([marco(1, "a"), marco(2, "b")])), "ab");
  assert.deepEqual(rangoDe("bytes=-3", 10), { start: 7, end: 9 });
  assert.equal(rangoDe("bytes=20-", 10), false);
  assert.equal(ruta(["nodo.x"], 1)["@id"], "starseed-nodo");
});
