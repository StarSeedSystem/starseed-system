/** NEN1222D · Nodos propios, ajuste del servidor de la sesión, invitación y sobres (`architecture/nodo-encuentro-1222.md` §3). */
import { describe, expect, it, vi } from "vitest";
import { SYNCED_KEYS, SYNCED_PREFIXES } from "@/lib/settings-sync";
import {
  CLAVE_NODOS, MOTIVO_HTTPS, borrarNodo, crearInvitacionNodo, exportarNodos, guardarNodo, guardarServidorSesion, leerInvitacionNodo,
  leerServidorSesion, listarNodos, nodoDeSesion, pedirPase, pedirTurn, probarNodo, urlNodoValida, urlWs, type NodoEncuentro,
} from "@/lib/nodos-encuentro/nodos";
import { abrirSobre, crearClaveSobre, sellarSobre } from "@/lib/nodos-encuentro/sobre";

const azar = (n: number) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => b.toString(16).padStart(2, "0")).join("");
const almacen = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
};
const paseDePrueba = () => `1800000000.${crearClaveSobre()}`;
const servidor = (cuerpo: unknown, status = 200) =>
  vi.fn<typeof fetch>(async () => new Response(JSON.stringify(cuerpo), { status }));
const nodo = (p: Partial<NodoEncuentro> = {}): NodoEncuentro => ({
  id: "n1", nombre: "Maggabox", url: "http://192.168.1.10:8788", modo: "privado", token: azar(24), ...p,
});

describe("urlNodoValida y urlWs", () => {
  it("acepta https y http solo hacia la red privada", () => {
    for (const u of ["http://192.168.1.10:8788", "https://ejemplo.com", "http://localhost:8788", "http://10.0.0.2", "http://172.16.0.1", "http://172.31.0.1", "http://169.254.1.1", "http://caja.local:8788/"])
      expect(urlNodoValida(u), u).toBe(true);
    for (const u of ["http://ejemplo.com", "http://172.32.0.1", "http://192.168.1.10.ejemplo.com", "http://10.ejemplo.com", "ws://192.168.1.10", "javascript:alert(1)", "", null, 7])
      expect(urlNodoValida(u), String(u)).toBe(false);
  });
  it("rechaza credenciales, ruta y parámetros", () => {
    for (const cola of ["/ruta", "/?a=1", "?", "#x"]) expect(urlNodoValida(`https://ejemplo.com${cola}`), cola).toBe(false);
    expect(urlNodoValida(`https://${["ana", "x"].join(":")}@ejemplo.com`)).toBe(false);
  });
  it("urlWs cambia el esquema y no lleva nada más que la ruta", () => {
    expect(urlWs("http://192.168.1.10:8788/", "llamada")).toBe("ws://192.168.1.10:8788/v1/llamada");
    expect(urlWs("https://ejemplo.com", "estacion")).toBe("wss://ejemplo.com/v1/estacion");
    expect(urlWs("http://ejemplo.com", "llamada")).toBeNull();
  });
});

describe("lista de nodos y ajuste de la sesión", () => {
  it("guarda, actualiza y borra; el token no sale en exportarNodos ni se sincroniza", () => {
    const a = almacen();
    const n = guardarNodo({ ...nodo({ nombre: `  ${"x".repeat(60)}` }), id: undefined }, a)!;
    expect(n.nombre).toHaveLength(40);
    expect(guardarNodo({ ...n, nombre: "Casa" }, a)?.id).toBe(n.id);
    expect(listarNodos(a)).toEqual([{ ...n, nombre: "Casa" }]);
    expect(exportarNodos(a)).toEqual([{ id: n.id, nombre: "Casa", url: n.url, modo: "privado" }]);
    expect(JSON.stringify(exportarNodos(a))).not.toContain(n.token);
    expect(guardarNodo(nodo({ url: "http://ejemplo.com" }), a)).toBeNull();
    expect((SYNCED_KEYS as readonly string[]).includes(CLAVE_NODOS)).toBe(false);
    expect((SYNCED_PREFIXES as readonly string[]).some((p) => CLAVE_NODOS.startsWith(p))).toBe(false);
    expect(borrarNodo(n.id, a)).toBe(true);
    expect(listarNodos(a)).toEqual([]);
  });
  it("de fábrica es auto para llamada y estación, también con lo guardado roto", () => {
    const a = almacen();
    for (const t of ["llamada", "estacion"] as const) expect(leerServidorSesion(t, a)).toEqual({ servidor: "auto" });
    a.setItem(CLAVE_NODOS, "{roto");
    expect(leerServidorSesion("llamada", a)).toEqual({ servidor: "auto" });
  });
  it("cada tipo guarda el suyo; borrar el nodo no devuelve la sesión al servidor global", () => {
    const a = almacen();
    guardarNodo(nodo(), a);
    guardarServidorSesion("llamada", { servidor: "solo-nodo", nodoId: "n1" }, a);
    expect(nodoDeSesion("llamada", a)?.id).toBe("n1");
    expect(leerServidorSesion("estacion", a).servidor).toBe("auto");
    borrarNodo("n1", a);
    expect(leerServidorSesion("llamada", a).servidor).toBe("solo-nodo");
    expect(nodoDeSesion("llamada", a)).toBeNull();
  });
});

describe("hablar con el nodo", () => {
  const sala = `ll-${azar(16)}`;
  it("desde una página https un nodo http da el motivo sin conectar", async () => {
    const f = servidor({});
    const o = { fetch: f, protocoloPagina: "https:" };
    const n = nodo();
    const no = { ok: false, motivo: MOTIVO_HTTPS };
    expect(await probarNodo(n.url, o)).toEqual(no);
    expect(await pedirPase(n, sala, 60, o)).toEqual(no);
    expect(await pedirTurn(n.url, sala, paseDePrueba(), o)).toEqual(no);
    expect(await crearInvitacionNodo(n, { modo: "nodo" }, o)).toEqual(no);
    expect(MOTIVO_HTTPS).toBe("Desde la web hace falta https; ábrelo en la app.");
    expect(f).not.toHaveBeenCalled();
  });
  it("probarNodo solo da por bueno un nodo que responde como tal", async () => {
    const salud = { ok: true, nombre: "Maggabox", modo: "privado", version: 1, llamadas: true, estaciones: true, turn: false };
    expect(await probarNodo(nodo().url, { fetch: servidor(salud) })).toEqual({ ok: true, nombre: "Maggabox", modo: "privado", llamadas: true, estaciones: true, turn: false });
    for (const f of [servidor({ ok: true }), servidor(salud, 500), vi.fn<typeof fetch>(async () => { throw new TypeError("red"); })])
      expect((await probarNodo(nodo().url, { fetch: f })).ok).toBe(false);
  });
  it("el token va solo en la cabecera de un nodo privado y el tiempo respeta el tope", async () => {
    const n = nodo();
    const pase = paseDePrueba();
    const f = servidor({ pase, caduca: 1800000000 });
    expect(await pedirPase(n, sala, 999_999, { fetch: f })).toEqual({ ok: true, pase, caduca: 1800000000 });
    const [url, init] = f.mock.calls[0];
    expect(url).toBe(`${n.url}/v1/pase`);
    expect(new Headers(init?.headers).get("authorization")).toBe(`Bearer ${n.token}`);
    expect(JSON.parse(String(init?.body))).toEqual({ sala, segundos: 43_200 });
    await pedirPase({ ...n, modo: "publico" }, sala, 999_999, { fetch: f });
    expect(new Headers(f.mock.calls[1][1]?.headers).get("authorization")).toBeNull();
    expect(JSON.parse(String(f.mock.calls[1][1]?.body)).segundos).toBe(7_200);
    expect((await pedirPase({ ...n, token: undefined }, sala, 60, { fetch: f })).ok).toBe(false);
    expect(f).toHaveBeenCalledTimes(2);
  });
  it("pedirTurn entrega solo un TURN con credencial; 404 es «no tiene»", async () => {
    const ice = { urls: "turn:192.168.1.10:3478", username: "1800000000:a", credential: azar(8) };
    const r = await pedirTurn(nodo().url, sala, paseDePrueba(), { fetch: servidor({ iceServers: [ice], caduca: 1800000000 }) });
    expect(r).toEqual({ ok: true, iceServers: [ice], caduca: 1800000000 });
    expect(await pedirTurn(nodo().url, sala, paseDePrueba(), { fetch: servidor({}, 404) })).toMatchObject({ ok: false, motivo: expect.stringContaining("retransmisión") });
    expect((await pedirTurn(nodo().url, sala, paseDePrueba(), { fetch: servidor({ iceServers: [], caduca: 1 }) })).ok).toBe(false);
  });
});

describe("invitación", () => {
  it("lleva sala, clave y pase, nunca el token, y el otro aparato la lee igual", async () => {
    const n = nodo({ nombre: "M".repeat(60) });
    const r = await crearInvitacionNodo(n, { modo: "solo-nodo" }, { fetch: servidor({ pase: paseDePrueba(), caduca: 1800000000 }) });
    if (!r.ok) throw new Error(r.motivo);
    expect(r.invitacion.s).toMatch(/^ll-[a-f0-9]{32,64}$/);
    expect(r.invitacion.n).toHaveLength(40);
    expect(JSON.stringify(r.invitacion)).not.toContain(n.token);
    expect(leerInvitacionNodo(JSON.parse(JSON.stringify({ ...r.invitacion, token: "sobra" })))).toEqual(r.invitacion);
    const mal = { u: "http://ejemplo.com", s: "ll-corta", k: "corta", p: "sin-firma", m: "global", n: 7 };
    for (const [campo, valor] of Object.entries(mal)) expect(leerInvitacionNodo({ ...r.invitacion, [campo]: valor }), campo).toBeNull();
    for (const v of [null, "texto", [], {}]) expect(leerInvitacionNodo(v)).toBeNull();
  });
});

describe("sobre", () => {
  it("abre con su sala y su clave; con otra sala, otra clave o un byte cambiado, no", async () => {
    const [clave, sala, texto] = [crearClaveSobre(), `ll-${azar(16)}`, '{"t":"llc.pres","ñ":"👋"}'];
    const c = (await sellarSobre(clave, sala, texto))!;
    expect(await abrirSobre(clave, sala, c)).toBe(texto);
    expect(await sellarSobre(clave, sala, texto)).not.toBe(c);
    expect(await abrirSobre(clave, `ll-${azar(16)}`, c)).toBeNull();
    expect(await abrirSobre(crearClaveSobre(), sala, c)).toBeNull();
    for (let i = 0; i < c.length; i++) {
      const roto = c.slice(0, i) + (c[i] === "A" ? "B" : "A") + c.slice(i + 1);
      expect(await abrirSobre(clave, sala, roto), `carácter ${i}`).toBeNull();
    }
    for (const v of ["", "no es base64 !", null, {}]) expect(await abrirSobre(clave, sala, v)).toBeNull();
    expect(await sellarSobre(clave, sala, "x".repeat(64_000))).toBeNull();
    expect(await sellarSobre("corta", sala, texto)).toBeNull();
  });
});
