import { randomBytes } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import WebSocket from "ws";

const { crearNodo } = await import("../../../../servicios/nodo-encuentro/servidor.mjs");

const azar = (bytes: number) => randomBytes(bytes).toString("hex");
const TOKEN = azar(24);
const salaLlamada = () => `ll-${azar(16)}`;
const pendientes: Array<() => unknown> = [];
afterEach(async () => {
  for (const cerrar of pendientes.splice(0).reverse()) await cerrar();
});

async function montar(entorno: Record<string, string> = {}, limites = {}) {
  const registro: string[] = [];
  const reloj = { ms: 1_800_000_000_000 };
  const nodo = crearNodo({
    entorno: { NODO_HOST: "127.0.0.1", NODO_PUERTO: "0", NODO_MODO: "privado", NODO_TOKEN: TOKEN, ...entorno } as unknown as NodeJS.ProcessEnv,
    ahora: () => reloj.ms,
    registrar: (linea: string) => void registro.push(linea),
    limites,
  });
  const base = `127.0.0.1:${await nodo.escuchar()}`;
  pendientes.push(() => nodo.cerrar());
  const post = (ruta: string, cuerpo: unknown, token?: string) =>
    fetch(`http://${base}${ruta}`, { method: "POST", body: JSON.stringify(cuerpo), headers: token ? { Authorization: `Bearer ${token}` } : {} });
  const pase = async (sala: string, token: string | undefined = TOKEN): Promise<string> =>
    (await (await post("/v1/pase", { sala, segundos: 600 }, token)).json()).pase;
  return { nodo, base, registro, reloj, post, pase };
}
type Nodo = Awaited<ReturnType<typeof montar>>;

/** Cliente con cola: `leer()` da el siguiente mensaje, `fin` el código de cierre. */
function abrir(n: Nodo, ruta: string, opciones: WebSocket.ClientOptions = {}) {
  const ws = new WebSocket(`ws://${n.base}${ruta}`, opciones);
  const cola: string[] = [];
  let avisar = () => {};
  ws.on("message", (d) => (cola.push(d.toString()), avisar()));
  ws.on("error", () => {});
  const fin = new Promise<number>((r) => ws.on("close", r));
  const abierto = new Promise((r) => ws.on("open", r));
  const leer = async () => {
    while (!cola.length) await new Promise<void>((r) => (avisar = r));
    return JSON.parse(cola.shift()!);
  };
  return { ws, cola, fin, abierto, leer };
}
async function entrar(n: Nodo, ruta: string, sala: string, pase: string) {
  const c = abrir(n, ruta);
  await c.abierto;
  c.ws.send(JSON.stringify({ t: "hola", v: 1, sala, pase }));
  return { ...c, listo: await c.leer() };
}

describe("nodo de encuentro · arranque y HTTP", () => {
  it("privado sin token (o con uno corto) no arranca y dice el motivo; público sí", () => {
    for (const NODO_TOKEN of ["", azar(8)]) {
      expect(() => crearNodo({ entorno: { NODO_MODO: "privado", NODO_TOKEN } as unknown as NodeJS.ProcessEnv })).toThrow(/NODO_TOKEN.*32/);
    }
    expect(() => crearNodo({ entorno: { NODO_MODO: "publico" } as unknown as NodeJS.ProcessEnv })).not.toThrow();
  });

  it("/salud dice lo justo, con CORS abierto y sin credenciales", async () => {
    const n = await montar({ NODO_NOMBRE: "Casa" });
    const r = await fetch(`http://${n.base}/salud`);
    expect(await r.json()).toEqual({ ok: true, nombre: "Casa", modo: "privado", version: 1, llamadas: true, estaciones: true, turn: false });
    expect(r.headers.get("access-control-allow-origin")).toBe("*");
    expect(r.headers.get("access-control-allow-credentials")).toBeNull();
    expect((await fetch(`http://${n.base}/v1/pase`, { method: "OPTIONS" })).status).toBe(204);
  });

  it("/v1/pase: 401 sin el Bearer correcto, tope de 12 h, 400 y 413 con cuerpos malos", async () => {
    const n = await montar();
    const sala = salaLlamada();
    expect((await n.post("/v1/pase", { sala, segundos: 60 })).status).toBe(401);
    expect((await n.post("/v1/pase", { sala, segundos: 60 }, azar(24))).status).toBe(401);
    const bien = await n.post("/v1/pase", { sala, segundos: 999_999 }, TOKEN);
    expect((await bien.json()).caduca).toBe(n.reloj.ms / 1000 + 43_200);
    expect((await n.post("/v1/pase", { sala: "otra", segundos: 60 }, TOKEN)).status).toBe(400);
    expect((await n.post("/v1/pase", { sala }, TOKEN)).status).toBe(400);
    expect((await n.post("/v1/pase", { sala, segundos: 60, relleno: "x".repeat(500_000) }, TOKEN)).status).toBe(413);
  });

  it("/v1/turn: 404 sin TURN, 401 con un pase de otra sala y credencial de una hora con el bueno", async () => {
    const sala = salaLlamada();
    const sin = await montar();
    expect((await sin.post("/v1/turn", { sala, pase: await sin.pase(sala) })).status).toBe(404);
    const n = await montar({ NODO_TURN_SECRETO: azar(16), NODO_TURN_URLS: "turn:nodo.local:3478, turns:nodo.local:5349" });
    expect((await n.post("/v1/turn", { sala, pase: await n.pase(salaLlamada()) })).status).toBe(401);
    const j = await (await n.post("/v1/turn", { sala, pase: await n.pase(sala) })).json();
    expect(j.caduca).toBe(n.reloj.ms / 1000 + 3_600);
    expect(j.iceServers.map((s: { urls: string }) => s.urls)).toEqual(["turn:nodo.local:3478", "turns:nodo.local:5349"]);
  });
});

describe("nodo de encuentro · WebSocket", () => {
  it("sin un saludo válido se cierra con 1008 y no recibe nada", async () => {
    const n = await montar({}, { esperaHolaMs: 400 });
    const sala = salaLlamada();
    const pase = await n.pase(sala);
    const mudo = abrir(n, "/v1/llamada");
    await mudo.abierto;
    const a = await entrar(n, "/v1/llamada", sala, pase);
    const b = await entrar(n, "/v1/llamada", sala, pase);
    a.ws.send('{"t":"sob","c":"uno"}');
    await b.leer();
    expect(await mudo.fin).toBe(1008);
    expect(mudo.cola).toEqual([]);
    const caducado = await n.pase(sala);
    n.reloj.ms += 601_000;
    const malos = [{ pase: caducado }, { pase: await n.pase(salaLlamada()) }, { pase: undefined }, { pase: await n.pase(sala), v: 2 }];
    for (const malo of malos) {
      const c = abrir(n, "/v1/llamada");
      await c.abierto;
      c.ws.send(JSON.stringify({ t: "hola", v: 1, sala, ...malo }));
      expect(await c.fin).toBe(1008);
      expect(c.cola).toEqual([]);
    }
    expect([a.ws.readyState, b.ws.readyState]).toEqual([WebSocket.OPEN, WebSocket.OPEN]);
  });

  it("en público el pase se pide sin token (tope 2 h), pero sigue siendo obligatorio", async () => {
    const n = await montar({ NODO_MODO: "publico", NODO_TOKEN: "" });
    const sala = salaLlamada();
    const j = await (await n.post("/v1/pase", { sala, segundos: 999_999 })).json();
    expect(j.caduca).toBe(n.reloj.ms / 1000 + 7_200);
    expect((await entrar(n, "/v1/llamada", sala, j.pase)).listo).toEqual({ t: "listo", n: 1 });
    const sinPase = abrir(n, "/v1/llamada");
    await sinPase.abierto;
    sinPase.ws.send(JSON.stringify({ t: "hola", v: 1, sala }));
    expect(await sinPase.fin).toBe(1008);
  });

  it("tres en una sala de llamada se oyen y el de otra sala no; una trama grande cierra con 1009", async () => {
    const n = await montar();
    const [sala, otra] = [salaLlamada(), salaLlamada()];
    const [pase, paseOtra] = [await n.pase(sala), await n.pase(otra)];
    const trio = [];
    for (let i = 0; i < 3; i++) trio.push(await entrar(n, "/v1/llamada", sala, pase));
    expect(trio.map((c) => c.listo.n)).toEqual([1, 2, 3]);
    const ajeno = await entrar(n, "/v1/llamada", otra, paseOtra);
    const vecino = await entrar(n, "/v1/llamada", otra, paseOtra);
    for (const [i, c] of trio.entries()) {
      c.ws.send(JSON.stringify({ t: "sob", c: `de-${i}` }));
      for (const oye of trio.filter((x) => x !== c)) expect(await oye.leer()).toEqual({ t: "sob", c: `de-${i}` });
    }
    vecino.ws.send('{"t":"sob","c":"vecino"}');
    expect(await ajeno.leer()).toEqual({ t: "sob", c: "vecino" }); // lo primero que oye es de su sala
    expect(trio.every((c) => c.cola.length === 0)).toBe(true); // y nadie recibe su propio sobre
    vecino.ws.send(JSON.stringify({ t: "sob", c: "x".repeat(64_000) }));
    expect(await vecino.fin).toBe(1009);
    expect(ajeno.cola).toEqual([]);
  });

  it("una estación reparte sus sobres y avisa de cuántos hay al entrar y al salir", async () => {
    const n = await montar();
    const sala = `estacion-vivo:${azar(8)}`;
    const pase = await n.pase(sala);
    const a = await entrar(n, "/v1/estacion", sala, pase);
    expect(await a.leer()).toEqual({ t: "rele", n: 1 });
    const b = await entrar(n, "/v1/estacion", sala, pase);
    expect([b.listo, await b.leer(), await a.leer()]).toEqual([{ t: "listo", n: 2 }, { t: "rele", n: 2 }, { t: "rele", n: 2 }]);
    a.ws.send('{"t":"est","n":7}');
    expect(await b.leer()).toEqual({ t: "est", n: 7 });
    b.ws.close();
    expect(await a.leer()).toEqual({ t: "rele", n: 1 });
  });

  it("saturado cierra con 1013, quien no contesta al latido se corta y nada viaja en la URL", async () => {
    const lleno = await montar({}, { maxConexiones: 1 });
    await abrir(lleno, "/v1/llamada").abierto;
    expect(await abrir(lleno, "/v1/llamada").fin).toBe(1013);
    const n = await montar({}, { latidoMs: 40 });
    const sordo = abrir(n, "/v1/llamada", { autoPong: false });
    expect(await sordo.fin).toBe(1006);
    expect(await abrir(n, "/v1/llamada?sala=x").fin).toBe(1006); // 404: ni siquiera abre
  });

  it("lo que se registra no lleva sala, pase, contenido, token ni IP", async () => {
    const n = await montar();
    const [sala, contenido] = [salaLlamada(), azar(12)];
    const pase = await n.pase(sala);
    const a = await entrar(n, "/v1/llamada", sala, pase);
    const b = await entrar(n, "/v1/llamada", sala, pase);
    a.ws.send(JSON.stringify({ t: "sob", c: contenido }));
    await b.leer();
    await n.nodo.cerrar();
    const todo = n.registro.join("\n");
    expect(todo).toContain('"entradas":2,"rechazadas":0,"entregas":1');
    for (const secreto of [sala, pase, contenido, TOKEN, "127.0.0.1"]) expect(todo).not.toContain(secreto);
  });
});
