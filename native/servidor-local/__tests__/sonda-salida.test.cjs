"use strict";
// INT1222-AC · ¿Tiene internet esta neurona? Una respuesta lenta, un parón del proceso o una conexión llena no son un corte.
const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const net = require("node:net");
const { once } = require("node:events");
const { Duplex } = require("node:stream");
const { Worker } = require("node:worker_threads");
const P = require("../puerta.cjs");

const OS = "93.184.216.34";
const SEGUNDO = "1.1.1.1";
const PLAZO = 250;

/** Una conexión de mentira: `que` es «contesta», «calla» o el código de error del sistema. */
function enchufe(que, alListo) {
  const s = new Duplex({ read() {}, write: (_b, _e, cb) => cb() });
  s.setTimeout = (ms, cb) => void setTimeout(cb, ms).unref();
  if (que === "contesta") setImmediate(alListo);
  else if (que !== "calla") setImmediate(() => s.emit("error", Object.assign(new Error(que), { code: que })));
  return s;
}

async function con(conectar, fn) {
  const puerta = P.crearPuertaLocal({ conectar, lookup: async () => [{ address: OS, family: 4 }], plazoSondaMs: PLAZO, segundoSitioMs: 60 });
  const s = http.createServer((q, r) => puerta.manejar(q, r)).listen(0, "127.0.0.1");
  await once(s, "listening");
  const pedir = async (accion, cuerpo) => (await fetch(`http://127.0.0.1:${s.address().port}${P.PREFIJO}${accion}`, { method: "POST", body: JSON.stringify(cuerpo) })).json();
  try {
    await fn(pedir);
  } finally {
    puerta.parar();
    s.closeAllConnections();
    s.close();
  }
}
/** Sonda contra dos sitios con ese comportamiento; devuelve la respuesta y a quién se llamó. */
async function sondar(delOs, delSegundo, host = "os.example.com") {
  const llamados = [];
  let r;
  await con(
    (_p, ip, cb) => (llamados.push(ip), enchufe(ip === SEGUNDO ? delSegundo : delOs, cb)),
    async (pedir) => (r = await pedir("sonda", { host, port: 443 })),
  );
  return { r, llamados };
}

test("si el servidor del OS contesta, no se molesta a nadie más", async () => {
  const { r, llamados } = await sondar("contesta", "contesta");
  assert.equal(r.ok, true);
  assert.ok(r.ms >= 1);
  assert.deepEqual(llamados, [OS]);
});

test("el servidor del OS no contesta o rechaza, pero otro sitio sí: hay internet", async () => {
  for (const falla of ["calla", "ECONNREFUSED"]) {
    const { r, llamados } = await sondar(falla, "contesta");
    assert.equal(r.ok, true, falla);
    assert.deepEqual(llamados, [OS, SEGUNDO]);
  }
});

test("nadie contesta: no hay internet, con duda; si el sistema dice que no hay red, sin duda", async () => {
  assert.deepEqual((await sondar("calla", "calla")).r, { ok: false, ms: null, duda: true });
  assert.deepEqual((await sondar("ENETUNREACH", "ENETUNREACH")).r, { ok: false, ms: null, duda: false });
});

test("un nombre que lleva a la red de casa no se confirma con otro sitio", async () => {
  const { r, llamados } = await sondar("contesta", "contesta", "127.0.0.1");
  assert.equal(r.ok, false);
  assert.deepEqual(llamados, []);
});

test("el proceso se queda parado más que el plazo, pero la conexión había llegado: hay internet", async () => {
  // El servidor va en otro hilo: así la conexión llega mientras este está parado, como con la Mac cargada.
  const w = new Worker(`const s=require("net").createServer(()=>{}).listen(0,"127.0.0.1",()=>require("worker_threads").parentPort.postMessage(s.address().port))`, { eval: true });
  const [puerto] = await once(w, "message");
  try {
    await con(
      (_p, ip, cb) => {
        if (ip === SEGUNDO) return enchufe("calla", cb);
        const s = net.connect(puerto, "127.0.0.1", cb);
        // Antes de que Node pueda atender la conexión: al volver, el plazo vencido y la conexión llegan en la misma vuelta.
        process.nextTick(() => {
          const t0 = Date.now();
          while (Date.now() - t0 < PLAZO + 100);
        });
        return s;
      },
      async (pedir) => assert.equal((await pedir("sonda", { host: "os.example.com", port: 443 })).ok, true),
    );
  } finally {
    await w.terminate();
  }
});

test("nadie contesta, pero a quien usa esta conexión le siguen llegando datos: hay internet", async () => {
  let prestado = null;
  await con(
    (_p, _ip, cb) => {
      if (prestado) return enchufe("calla", cb);
      prestado = enchufe("contesta", cb);
      return prestado;
    },
    async (pedir) => {
      assert.ok((await pedir("tcp", { host: "web.example.com", port: 443 })).id);
      const reloj = setInterval(() => prestado.push(Buffer.from("datos")), 40);
      assert.deepEqual(await pedir("sonda", { host: "os.example.com", port: 443 }), { ok: true, ms: null });
      clearInterval(reloj);
      assert.equal((await pedir("sonda", { host: "os.example.com", port: 443 })).ok, false, "sin datos nuevos ya no vale");
    },
  );
});
