/**
 * Prueba real del nodo de relevo (DSM1222F): `node --test prueba-nodo.mjs`. Necesita el motor (LEEME.md).
 * Arranca el programa como proceso aparte y dos extremos en este aparato, uno por WebSocket y otro por
 * TCP, que solo se pueden encontrar a través del nodo. Sin antenas y sin salir a internet.
 */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { chmod, mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { leerConfig, resumirEstado } from "./nodo-relevo.mjs";

const PROGRAMA = fileURLToPath(new URL("./nodo-relevo.mjs", import.meta.url));
const NOMBRE = { appName: "starseed", aspects: ["malla"] };

async function puertoLibre() {
  const s = createServer().listen(0, "127.0.0.1");
  await once(s, "listening");
  const { port } = s.address();
  s.close();
  await once(s, "close");
  return port;
}

async function lanzar(env) {
  const p = spawn(process.execPath, [PROGRAMA], { env: { ...process.env, ...env }, stdio: ["ignore", "pipe", "pipe"] });
  let salida = "";
  for (const s of [p.stdout, p.stderr]) s.on("data", (d) => (salida += d));
  while (!salida.includes("Nodo de relevo en")) {
    if (p.exitCode !== null) throw new Error(`el nodo no arrancó: ${salida}`);
    await new Promise((r) => setTimeout(r, 50));
  }
  return { parar: async () => (p.kill("SIGTERM"), (await once(p, "exit"))[0]) };
}

function logrado(r) {
  assert.equal(r.tag, "Succeeded", JSON.stringify(r.data));
  return r.data.data;
}

test("la configuración escucha solo en este aparato y rechaza valores malos", () => {
  assert.equal(leerConfig({}).direccion, "127.0.0.1");
  assert.throws(() => leerConfig({ STARSEED_RETICULUM_PUERTO_WS: "hola" }), /PUERTO_WS/);
  assert.throws(() => leerConfig({ STARSEED_RETICULUM_PUERTO_WS: "4242" }), /distintos/);
});

test("el resumen no deja pasar direcciones, nombres ni detalles de fallo", () => {
  const i = { kind: "TcpServer", health: "Failed", name: "203.0.113.7:9", failureDetail: "203.0.113.7", interfaceId: "secreto" };
  const r = resumirEstado({ interfaces: [i], routes: [{ destination: "secreto" }], runtime: { routeCount: 1, rxBytes: 5n } }, "encendido");
  assert.doesNotMatch(JSON.stringify(r), /203\.0|secreto/);
  assert.deepEqual([r.entradas.TcpServer, r.rutas, r.bytesRecibidos], [{ total: 1, conectadas: 0 }, 1, 5]);
});

test("un paquete y 60 kB cruzan el nodo; la identidad se conserva cerrada", { timeout: 60_000 }, async (t) => {
  const { Prns, Tag } = await import("personal-rns");
  const carpeta = await mkdtemp(join(tmpdir(), "relevo-"));
  t.after(() => rm(carpeta, { recursive: true, force: true }));
  const [ws, tcp] = [await puertoLibre(), await puertoLibre()];
  const env = { STARSEED_RETICULUM_CARPETA: carpeta, STARSEED_RETICULUM_PUERTO_WS: `${ws}`, STARSEED_RETICULUM_PUERTO_TCP: `${tcp}`, STARSEED_RETICULUM_ESTADO_S: "1" };
  let nodo = await lanzar(env);
  t.after(() => nodo?.parar());

  const extremo = async (entrada) => {
    const destinations = [Tag("Single", { name: NOMBRE, identity: Tag("HostIdentity"), requestHandlers: [] })];
    const c = await Prns.create({ identity: Tag("GenerateEphemeral"), role: "Endpoint", destinations });
    assert.equal(c.tag, "Ready");
    t.after(() => c.data.stop());
    logrado(await c.data.attachInterface(entrada));
    return c.data;
  };
  const a = await extremo(Tag("WebSocketClient", { target: `ws://127.0.0.1:${ws}`, framing: "Auto" }));
  const b = await extremo(Tag("TcpClient", { target: `127.0.0.1:${tcp}`, bitrate: Tag("Auto") }));
  const destino = b.destinationHashes[0];
  logrado(await b.setDestinationResourceStrategy(destino, Tag("Accept", { maximumUncompressedBytes: 100_000, acceptCompressed: true })));
  const llegadas = b.claimEvents().data[Symbol.asyncIterator]();
  const siguiente = async (tag) => {
    for (;;) {
      const { value, done } = await llegadas.next();
      assert.ok(!done, `el extremo se paró esperando ${tag}`);
      if (value.tag === tag) return value.data;
    }
  };

  logrado(await b.announce(destino));
  assert.equal(logrado(await a.requestPath(destino)).hops, 2, "la ruta debe pasar por el nodo");
  const corto = randomBytes(200);
  logrado(await a.sendSinglePacket(destino, corto));
  assert.deepEqual(Buffer.from((await siguiente("SingleDelivery")).plaintext), corto);

  const largo = randomBytes(60_000);
  const { linkId } = logrado(await a.establishLink(destino));
  const [envio, recurso] = await Promise.all([a.sendResource(linkId, largo), siguiente("ResourceAvailable")]);
  logrado(envio);
  const trozos = [];
  for await (const x of recurso.resource.claim().data) trozos.push(x);
  assert.deepEqual(Buffer.concat(trozos), largo);

  await new Promise((r) => setTimeout(r, 1500));
  const texto = await readFile(join(carpeta, "estado.json"), "utf8");
  assert.ok(JSON.parse(texto).bytesRecibidos > 60_000, texto);
  assert.ok(!texto.includes(Buffer.from(destino).toString("hex")) && !texto.includes("127.0.0.1"), texto);

  const archivo = join(carpeta, "identidad");
  const antes = await readFile(archivo);
  assert.equal((await stat(archivo)).mode & 0o777, 0o600);
  await chmod(archivo, 0o644);
  assert.equal(await nodo.parar(), 0);
  assert.equal(JSON.parse(await readFile(join(carpeta, "estado.json"), "utf8")).vida, "apagado");
  nodo = await lanzar(env);
  assert.deepEqual(await readFile(archivo), antes);
  assert.equal((await stat(archivo)).mode & 0o777, 0o600);
});
