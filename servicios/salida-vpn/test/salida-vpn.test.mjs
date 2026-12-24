import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { crearVerificador } from "../../puerta-datos/src/jwt.mjs";
import { clavesEc, CUENTA, fetchFalso, OTRA, PROYECTO, sesion } from "../../puerta-datos/test/ayudas.mjs";
import { crearAccesos } from "../src/accesos.mjs";
import { asegurarRuta, ID } from "../src/ruta-caddy.mjs";
import { crearServidor } from "../src/servidor.mjs";

const INTRUSA = "00000000-0000-4000-8000-0000000000ff";
const k = clavesEc();
const clave = (n) => Buffer.alloc(32, n).toString("base64");
const dirs = [];
const servidores = [];
after(() => { servidores.forEach((s) => s.close()); dirs.forEach((d) => rmSync(d, { recursive: true })); });

async function montar() {
  const dir = mkdtempSync(join(tmpdir(), "vpn-"));
  dirs.push(dir);
  let t = Date.now();
  const ahora = () => t;
  const accesos = crearAccesos({ dir, dueno: CUENTA, ahora });
  const verificador = crearVerificador({ supabaseUrl: PROYECTO, fetch: fetchFalso({ "GET /auth/v1/.well-known/jwks.json": () => [200, { keys: [k.jwk] }] }) });
  const s = crearServidor({ accesos, verificador, origenes: ["https://os.ejemplo"], ahora, nodo: () => ({ publica: clave(9), punto: "nodo.ejemplo:51820", nombre: "Nodo" }) });
  servidores.push(s);
  await new Promise((r) => s.listen(0, "127.0.0.1", r));
  const pedir = async (cuenta, ruta, cuerpo, cab = {}) => {
    const r = await fetch(`http://127.0.0.1:${s.address().port}/vpn/${ruta}`, { method: cuerpo ? "POST" : "GET", headers: { ...(cuenta && { authorization: `Bearer ${sesion(k, { sub: cuenta, email: `${cuenta.slice(-2)}@ejemplo.org` })}` }), ...cab }, body: cuerpo && JSON.stringify(cuerpo) });
    return { estado: r.status, cab: r.headers, ...(await r.json()) };
  };
  return { pedir, dir, avanzar: (ms) => { t += ms; }, altas: () => readFileSync(join(dir, "altas.txt"), "utf8") };
}

test("invitar no abre nada: hay que pedir, aprobar y activar; quitar corta", async () => {
  const { pedir, altas } = await montar();
  const { codigo } = await pedir(CUENTA, "invitar", { nombre: "Luz", dias: 7 });
  const { id, estado } = await pedir(OTRA, "pedir", { codigo, aparato: "Tableta" });
  assert.equal(estado, "pendiente");
  assert.equal((await pedir(OTRA, "activar", { id, publica: clave(1) })).estado, 409);
  assert.equal((await pedir(OTRA, "aprobar", { id })).estado, 403); // nadie se aprueba a sí mismo
  assert.equal(altas(), "");
  const v = await pedir(CUENTA, "ver");
  assert.deepEqual([v.personas[0].nombre, v.personas[0].correo, v.personas[0].aparato], ["Luz", "ee@ejemplo.org", "Tableta"]);
  await pedir(CUENTA, "aprobar", { id });
  const c = await pedir(OTRA, "activar", { id, publica: clave(1) });
  assert.deepEqual([c.ip, c.servidor, c.punto], ["10.84.1.2", clave(9), "nodo.ejemplo:51820"]);
  assert.match(altas(), /^10\.84\.1\.2 \S{44} \S{44} \d{10}\n$/);
  await pedir(CUENTA, "quitar", { id });
  assert.equal(altas(), "");
  assert.equal((await pedir(OTRA, "ver")).accesos.length, 0);
});

test("la invitación sirve una vez y caduca", async () => {
  const { pedir, avanzar } = await montar();
  const { codigo } = await pedir(CUENTA, "invitar", { nombre: "Luz", dias: 0 });
  assert.equal((await pedir(OTRA, "pedir", { codigo: "otro" })).estado, 404);
  assert.equal((await pedir(OTRA, "pedir", { codigo })).estado, "pendiente");
  assert.equal((await pedir(INTRUSA, "pedir", { codigo })).estado, 404);
  const b = await pedir(CUENTA, "invitar", { nombre: "Sol", dias: 0 });
  avanzar(8 * 86_400_000);
  assert.equal((await pedir(INTRUSA, "pedir", { codigo: b.codigo })).estado, 404);
});

test("cada quien ve y toca solo lo suyo", async () => {
  const { pedir } = await montar();
  const { codigo } = await pedir(CUENTA, "invitar", { nombre: "Luz", dias: 0 });
  const { id } = await pedir(OTRA, "pedir", { codigo });
  const v = await pedir(INTRUSA, "ver");
  assert.deepEqual([v.dueno, v.accesos, v.personas, v.invitaciones], [false, [], undefined, undefined]);
  for (const [o, c] of [["quitar", { id }], ["activar", { id, publica: clave(2) }]]) assert.equal((await pedir(INTRUSA, o, c)).estado, 404);
  assert.equal((await pedir(INTRUSA, "invitar", { nombre: "x", dias: 0 })).estado, 403);
  assert.equal((await pedir(null, "ver")).estado, 401);
  assert.equal((await pedir(OTRA, "quitar", { id })).estado, 200); // y puede irse cuando quiera
});

test("lo que se aprueba por unos días deja de entrar al cumplirse", async () => {
  const { pedir, avanzar, altas } = await montar();
  const { codigo } = await pedir(CUENTA, "invitar", { nombre: "Luz", dias: 1 });
  const { id } = await pedir(OTRA, "pedir", { codigo });
  await pedir(CUENTA, "aprobar", { id });
  await pedir(OTRA, "activar", { id, publica: clave(1) });
  avanzar(86_400_001);
  await pedir(CUENTA, "ver");
  assert.equal(altas(), "");
});

test("los aparatos de quien lleva el nodo entran sin invitación, y activar de nuevo cambia la clave", async () => {
  const { pedir, altas } = await montar();
  const { id, estado } = await pedir(CUENTA, "pedir", { aparato: "Mac" });
  assert.equal(estado, "aprobado");
  assert.equal((await pedir(CUENTA, "activar", { id, publica: "x 0\n10.0.0.1" })).estado, 400);
  assert.equal((await pedir(CUENTA, "activar", { id, publica: clave(1) })).ip, "10.84.2.2");
  await pedir(CUENTA, "activar", { id, publica: clave(2) });
  assert.ok(altas().includes(clave(2)) && !altas().includes(clave(1)));
});

test("otra web no puede llamar", async () => {
  const { pedir } = await montar();
  assert.equal((await pedir(CUENTA, "ver", null, { origin: "https://malo.ejemplo" })).estado, 403);
  assert.equal((await pedir(CUENTA, "ver", null, { origin: "https://os.ejemplo" })).cab.get("access-control-allow-origin"), "https://os.ejemplo");
});

test("la ruta de Caddy va delante de la puerta de datos y no la toca", async () => {
  const otra = { "@id": "starseed-puerta-datos", match: [{ host: ["datos.x"] }], terminal: true };
  let rutas = [otra];
  const pedir = async (url, init = {}) => {
    if (init.method === "PUT") rutas = [JSON.parse(init.body), ...rutas];
    if (init.method === "DELETE") rutas = rutas.filter((r) => r["@id"] !== ID);
    return { ok: true, status: 200, json: async () => ({ srv0: { listen: [":443"], routes: rutas } }) };
  };
  const poner = () => asegurarRuta({ admin: "", host: "datos.x", puerto: 1, pedir });
  assert.equal(await poner(), "puesta");
  assert.equal(await poner(), "ya-estaba");
  rutas.reverse(); // la puerta de datos se volvió a poner delante
  assert.equal(await poner(), "puesta");
  assert.deepEqual(rutas.map((r) => r["@id"]), [ID, "starseed-puerta-datos"]);
  assert.deepEqual(rutas[1], otra);
});
