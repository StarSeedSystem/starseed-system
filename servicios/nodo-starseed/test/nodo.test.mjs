import assert from "node:assert/strict";
import { test } from "node:test";
import { ErrorNodo } from "../src/error.mjs";
import { porHora, TARIFA_INICIAL } from "../src/medidor.mjs";
import { ANA, BEA, id, nodoDe } from "./ayudas.mjs";

const cerca = (a, b, margen = 0.02) => assert.ok(Math.abs(a - b) <= margen, `${a} no está cerca de ${b}`);
const neurona = { vcpu: 0.5, ramMb: 512, discoMb: 1024, apagarMin: 0 };
const porHoraDe = (c, on = true) => porHora("neurona", c, on, TARIFA_INICIAL);

test("una neurona encendida 3 h cobra lo medido, y parada solo el disco", async () => {
  const n = nodoDe();
  await n.recursos.crear(ANA, id(1), "neurona", "Mi neurona", neurona);
  await n.recursos.encender(ANA, id(1));
  await n.pasar(180);
  await n.recursos.pararMio(ANA, id(1));
  const r = n.estado.recurso(id(1));
  cerca(r.gastado + r.acumulado, porHoraDe(neurona) * 3);
  await n.pasar(60);
  await n.recursos.borrar(ANA, id(1), async () => {});
  cerca(1000 - n.cartera.saldo, porHoraDe(neurona) * 3 + porHoraDe(neurona, false), 0.03);
  assert.equal(n.cartera.apartado(), 0);
});

test("sin Semillas se suspende, no genera deuda y no gasta más de lo que había", async () => {
  const n = nodoDe({ saldo: 3 });
  await n.recursos.crear(ANA, id(1), "neurona", "Mi neurona", neurona);
  await n.recursos.encender(ANA, id(1));
  await n.pasar(400);
  // Lo poco que queda no da para otra hora encendida, pero sí para guardar el disco.
  assert.deepEqual([n.estado.recurso(id(1)).estado, n.ejecutor.vivos.size], ["parado", 0]);
  assert.match(n.estado.recurso(id(1)).motivo, /no hay Semillas/);
  n.cartera.saldo = 0;
  await n.pasar(1500);
  const r = n.estado.recurso(id(1));
  assert.equal(r.estado, "sin-semillas");
  assert.ok(n.cartera.saldo >= 0);
  const debe = r.acumulado;
  await n.pasar(600);
  assert.equal(n.estado.recurso(id(1)).acumulado, debe);
  await assert.rejects(n.recursos.encender(ANA, id(1)), (e) => e instanceof ErrorNodo && e.codigo === 402);
  n.cartera.saldo = 50;
  await n.recursos.encender(ANA, id(1));
  assert.equal(n.estado.recurso(id(1)).estado, "encendido");
});

test("con la cartera caída sigue como mucho una bolsa más y luego se suspende", async () => {
  const n = nodoDe();
  await n.recursos.crear(ANA, id(1), "neurona", "Mi neurona", neurona);
  await n.recursos.encender(ANA, id(1));
  n.cartera.caida = true;
  await n.pasar(70);
  assert.equal(n.estado.recurso(id(1)).estado, "encendido");
  await n.pasar(80);
  assert.equal(n.estado.recurso(id(1)).estado, "sin-semillas");
  n.cartera.caida = false;
  await n.pasar(2);
  assert.equal(n.estado.recurso(id(1)).estado, "parado");
  assert.equal([...n.cartera.reservas.values()].filter((r) => r.real === null).length, 1);
});

test("un cambio de tarifa no toca lo ya usado", async () => {
  const n = nodoDe();
  await n.recursos.crear(ANA, id(1), "neurona", "Mi neurona", neurona);
  await n.recursos.encender(ANA, id(1));
  await n.pasar(30);
  n.cartera.tarifaExtra = { vcpuHora: 15, ramGbHora: 10, discoGbMes: 120 };
  await n.pasar(30);
  const r = n.estado.recurso(id(1));
  cerca(r.gastado + r.acumulado, porHoraDe(neurona) * 0.5 + porHoraDe(neurona) * 10 * 0.5, 0.35);
});

test("se apaga sola si nadie la usa, y si termina por su cuenta se nota", async () => {
  const n = nodoDe();
  await n.recursos.crear(ANA, id(1), "neurona", "Una", { ...neurona, vcpu: 0.3, apagarMin: 30 });
  await n.recursos.crear(ANA, id(2), "neurona", "Dos", { ...neurona, vcpu: 0.3 });
  await n.recursos.encender(ANA, id(1));
  await n.recursos.encender(ANA, id(2));
  n.ejecutor.vivos.delete(id(2));
  await n.pasar(32);
  assert.match(n.estado.recurso(id(1)).motivo, /30 minutos/);
  assert.equal(n.estado.recurso(id(2)).estado, "parado");
});

test("no admite más de lo que ofrece ni deja al nodo sin memoria", async () => {
  const n = nodoDe();
  await n.recursos.crear(ANA, id(1), "neurona", "Una", { ...neurona, vcpu: 0.8 });
  await n.recursos.crear(ANA, id(2), "neurona", "Dos", { ...neurona, vcpu: 0.8 });
  await n.recursos.encender(ANA, id(1));
  await assert.rejects(n.recursos.encender(ANA, id(2)), /quedan 0.2 de procesador/);
  await assert.rejects(n.recursos.crear(ANA, id(3), "neurona", "Tres", { ...neurona, discoMb: 5000 }), /MB de disco/);
  await n.recursos.pararMio(ANA, id(1));
  n.t.ram = 1300;
  await assert.rejects(n.recursos.encender(ANA, id(2)), /usando su memoria/);
  n.t.ram = 5000;
  await n.recursos.encender(ANA, id(2));
  n.t.ram = 500;
  await n.pasar(1);
  assert.match(n.estado.recurso(id(2)).motivo, /necesitaba su memoria/);
});

test("si no se puede crear o encender, no se cobra nada", async () => {
  const n = nodoDe();
  n.ejecutor.falla = "crear";
  await assert.rejects(n.recursos.crear(ANA, id(1), "neurona", "Una", neurona));
  assert.equal(n.estado.recurso(id(1)), null);
  assert.equal(n.cartera.saldo, 1000);
  n.ejecutor.falla = null;
  await n.recursos.crear(ANA, id(1), "neurona", "Una", neurona);
  await n.recursos.crear(ANA, id(1), "neurona", "Una", neurona); // repetir la petición no crea otra
  assert.equal(n.estado.recursos().length, 1);
  n.ejecutor.falla = "encender";
  await assert.rejects(n.recursos.encender(ANA, id(1)));
  assert.equal(n.estado.recurso(id(1)).estado, "parado");
  await n.recursos.borrar(ANA, id(1), async () => {});
  assert.equal(n.cartera.saldo, 1000);
});

test("tras un corte devuelve lo que quedó apartado sin dueño", async () => {
  const n = nodoDe();
  await n.cartera.reservar(ANA, "ia", 5, "perdida");
  await n.latir();
  assert.equal(n.cartera.saldo, 1000);
});

async function servir(n) {
  await new Promise((r) => n.servidor.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${n.servidor.address().port}`;
  const pedir = (quien, metodo, ruta, datos, cab = {}) => fetch(`${base}${ruta}`, {
    method: metodo, headers: { ...(quien ? { authorization: `Bearer ${quien}` } : {}), ...cab },
    body: datos === undefined || typeof datos === "string" ? datos : JSON.stringify(datos),
  });
  return { base, pedir, cerrar: () => { n.servidor.close(); n.servidor.closeAllConnections(); } };
}

test("API: cada quien ve solo lo suyo y hace falta sesión y permiso", async (t) => {
  const n = nodoDe(), s = await servir(n);
  t.after(s.cerrar);
  assert.equal((await s.pedir(null, "GET", "/v1/mio")).status, 401);
  assert.equal((await s.pedir("bea", "POST", "/v1/recursos", { id: id(1), tipo: "neurona", nombre: "x" })).status, 403);
  const r = await s.pedir("ana", "POST", "/v1/recursos", { id: id(1), tipo: "neurona", nombre: "Mía", config: neurona });
  assert.equal(r.status, 201);
  for (const [m, p] of [["GET", ""], ["DELETE", ""], ["POST", "/encender"], ["POST", "/orden"], ["GET", "/registros"]]) assert.equal((await s.pedir("bea", m, `/v1/recursos/${id(1)}${p}`, m === "POST" ? {} : undefined)).status, 404);
  assert.equal((await s.pedir("ana", "POST", `/v1/recursos/${id(1)}/orden`, { orden: "echo hola" })).status, 409);
  assert.equal((await s.pedir("ana", "POST", `/v1/recursos/${id(1)}/encender`)).status, 200);
  assert.equal((await (await s.pedir("ana", "POST", `/v1/recursos/${id(1)}/orden`, { orden: "echo hola" })).json()).texto, "hola\n");
  assert.equal((await (await s.pedir("bea", "GET", "/v1/mio")).json()).recursos.length, 0);
  const o = await s.pedir(null, "GET", "/v1/nodo", undefined, { origin: "https://malo.test" });
  assert.equal(o.headers.get("access-control-allow-origin"), null);
});

test("almacén: guarda, da trozos, comparte, respeta la cuota y nunca retiene lo tuyo", async (t) => {
  const n = nodoDe(), s = await servir(n);
  t.after(s.cerrar);
  assert.equal((await s.pedir("ana", "PUT", "/v1/archivos/a.txt", "hola")).status, 409);
  await s.pedir("ana", "POST", "/v1/recursos", { id: id(1), tipo: "almacen", nombre: "Almacén", config: { discoMb: 100 } });
  assert.equal((await s.pedir("ana", "PUT", "/v1/archivos/notas/a%20b.txt", "hola mundo", { "content-type": "text/html" })).status, 200);
  assert.equal(await (await s.pedir("ana", "GET", "/v1/archivos/notas/a%20b.txt", undefined, { range: "bytes=5-" })).text(), "mundo");
  assert.equal((await s.pedir("bea", "GET", "/v1/archivos/notas/a%20b.txt")).status, 404);
  assert.equal((await s.pedir("ana", "PUT", "/v1/archivos/x/..%2F..%2Fy", "z")).status, 400);
  const { enlace } = await (await s.pedir("ana", "POST", "/v1/archivos/notas/a%20b.txt", { compartir: true })).json();
  const pub = await s.pedir(null, "GET", new URL(enlace).pathname);
  assert.equal(await pub.text(), "hola mundo");
  assert.match(pub.headers.get("content-security-policy"), /^sandbox/);
  await s.pedir("ana", "POST", "/v1/archivos/notas/a%20b.txt", { compartir: false });
  assert.equal((await s.pedir(null, "GET", new URL(enlace).pathname)).status, 404);
  n.estado.q("update archivos set bytes = ? where cuenta = ?").run(100 * 1_048_576 - 3, ANA);
  assert.equal((await s.pedir("ana", "PUT", "/v1/archivos/b", "hola")).status, 413);
  n.estado.q("update archivos set bytes = 10").run();
  n.estado.cambiar(id(1), { estado: "sin-semillas" });
  assert.equal((await s.pedir("ana", "PUT", "/v1/archivos/b", "hola")).status, 402);
  assert.equal((await s.pedir("ana", "GET", "/v1/archivos/notas/a%20b.txt")).status, 200);
  assert.equal((await s.pedir("ana", "DELETE", "/v1/archivos/notas/a%20b.txt")).status, 200);
});

test("IA: cobra los tokens medidos y nada si falla", async (t) => {
  let bien = true;
  const n = nodoDe({ env: { NODO_IA_URL: "http://ia", NODO_IA_MODELOS: "starseed/ligero" }, fetchIa: async () => (bien ? Response.json({ choices: [{ message: { content: "sí" } }], usage: { total_tokens: 500 } }) : new Response("", { status: 500 })) });
  const s = await servir(n);
  t.after(s.cerrar);
  const p = { modelo: "starseed/ligero", mensajes: [{ role: "user", content: "¿Hola?" }] };
  const r = await (await s.pedir("ana", "POST", "/v1/ia", p)).json();
  assert.deepEqual([r.texto, r.gasto], ["sí", 0.1]);
  cerca(n.cartera.saldo, 999.9, 1e-6);
  bien = false;
  assert.equal((await s.pedir("ana", "POST", "/v1/ia", p)).status, 502);
  cerca(n.cartera.saldo, 999.9, 1e-6);
});
