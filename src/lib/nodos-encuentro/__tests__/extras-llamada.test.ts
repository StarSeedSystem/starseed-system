/** NEN1222F · El nodo elegido en una llamada: qué canal, qué servidores y qué pasa si no contesta (contrato §1 y §3). */
import { afterEach, describe, expect, it, vi } from "vitest";
import { adjuntoLlamadaDe, crearAdjuntoLlamada } from "@/lib/llamadas/adjunto";
import type { ConexionCanal } from "@/lib/llamadas/senalizacion";
import { leerLlamada } from "@/lib/mensajeria/neuronas/datos-neurona";
import { conNodo, nodoDeInvitacion, prepararNodoLlamada, type CaminosLlamada } from "../extras-llamada";
import type { InvitacionNodo, NodoEncuentro } from "../nodos";
import { crearClaveSobre } from "../sobre";

const azar = (n: number) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => b.toString(16).padStart(2, "0")).join("");
const nodo: NodoEncuentro = { id: "n1", nombre: "Maggabox", url: "https://nodo.example", modo: "privado", token: azar(24) };
const pase = `1800000000.${crearClaveSobre()}`;
const TURN: RTCIceServer = { urls: "turn:nodo.example:3478", username: "u", credential: azar(8) };
const GLOBAL: RTCIceServer = { urls: "stun:global.example:3478" };
const SESION = "0f8e0c4e-5a1b-4c2d-9e3f-1a2b3c4d5e6f";

const responder = (cuerpo: unknown, status = 200) => new Response(JSON.stringify(cuerpo), { status });
/** Un nodo que contesta; `turn: false` = no retransmite. */
const servidor = (turn = true) =>
  vi.fn<typeof fetch>(async (url) => {
    const ruta = new URL(String(url)).pathname;
    if (ruta === "/v1/pase") return responder({ pase, caduca: 1_800_000_000 });
    if (ruta === "/v1/turn") return turn ? responder({ iceServers: [TURN], caduca: 1_800_000_000 }) : responder({}, 404);
    return responder({ ok: true, nombre: "Maggabox", modo: "privado", version: 1, llamadas: true, estaciones: true, turn });
  });
/** Un nodo que no contesta nunca: solo termina cuando quien pregunta se cansa. */
const mudo = () =>
  vi.fn<typeof fetch>((_url, init) => new Promise((_ok, mal) => init?.signal?.addEventListener("abort", () => mal(new Error("tope")))));

const deps = (f: typeof fetch) => ({ fetch: f, protocoloPagina: "https:", WebSocketImpl: null });
const directo = { tema: "directo" } as ConexionCanal;
const base = (): CaminosLlamada => ({
  iceServers: [GLOBAL], hayTurn: false, tema: "llamada:privado", resolverTema: async () => "llamada:privado", canalesDirectos: () => [directo],
});
const temas = (c: CaminosLlamada) => c.canalesDirectos?.().map((x) => x.tema);
const invitar = (m: InvitacionNodo["m"]): InvitacionNodo => ({ u: nodo.url, s: `ll-${azar(16)}`, k: crearClaveSobre(), p: pase, m, n: "Maggabox" });

afterEach(() => vi.useRealTimers());

describe("quien llama", () => {
  it("con auto o global no pregunta a ningún nodo y los caminos son los mismos", async () => {
    const f = servidor();
    for (const s of ["auto", "global"] as const) expect(await prepararNodoLlamada({ servidor: s, nodoId: "n1" }, [nodo], deps(f))).toBeNull();
    expect(f).not.toHaveBeenCalled();
    const antes = base();
    expect(conNodo(antes, null, SESION, "a")).toBe(antes);
  });

  it("con nodo añade su canal y su TURN delante, y conserva los demás", async () => {
    const n = await prepararNodoLlamada({ servidor: "nodo", nodoId: "n1" }, [nodo], deps(servidor()));
    expect(n).toMatchObject({ soloNodo: false, iceServers: [TURN], invitacion: { u: nodo.url, p: pase, m: "nodo", n: "Maggabox" } });
    expect(JSON.stringify(n?.invitacion)).not.toContain(nodo.token);
    const c = conNodo(base(), n, SESION, "a");
    expect(c).toMatchObject({ iceServers: [TURN, GLOBAL], hayTurn: true, tema: "llamada:privado" });
    expect(c.resolverTema).toBeTypeOf("function");
    // Va delante: el motor busca desde el final, así que el enlace directo sigue ganando y el nodo nunca es el que sobra.
    expect(temas(c)).toEqual([`nodo:${SESION}`, "directo"]);
  });

  it("con solo-nodo no queda nada del servidor global, y lo directo sigue", async () => {
    const n = await prepararNodoLlamada({ servidor: "solo-nodo", nodoId: "n1" }, [nodo], deps(servidor()));
    const c = conNodo(base(), n, SESION, "a");
    expect(c).toMatchObject({ iceServers: [TURN], hayTurn: true, tema: null });
    expect(c.resolverTema).toBeUndefined();
    expect(temas(c)).toEqual([`nodo:${SESION}`, "directo"]);
  });

  it("un nodo sin retransmisión sirve igual para las señales", async () => {
    const n = await prepararNodoLlamada({ servidor: "solo-nodo", nodoId: "n1" }, [nodo], deps(servidor(false)));
    expect(n?.invitacion?.m).toBe("solo-nodo");
    expect(n?.texto).toContain("sin retransmisión");
    expect(conNodo(base(), n, SESION, "a")).toMatchObject({ iceServers: [], hayTurn: false, tema: null });
  });

  it("si no contesta en 4 s: con nodo sigue por lo demás y avisa; con solo-nodo no hay camino y dice por qué", async () => {
    vi.useFakeTimers();
    for (const servidorSesion of ["nodo", "solo-nodo"] as const) {
      const alAcabar = vi.fn();
      const promesa = prepararNodoLlamada({ servidor: servidorSesion, nodoId: "n1" }, [nodo], deps(mudo()));
      void promesa.then(alAcabar);
      await vi.advanceTimersByTimeAsync(3_900);
      expect(alAcabar).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(200);
      expect(alAcabar).toHaveBeenCalledTimes(1);
      const n = await promesa;
      expect(n).toMatchObject({ invitacion: null, canal: null, soloNodo: servidorSesion === "solo-nodo" });
      expect(n?.texto).toContain("«Maggabox» no está disponible: el nodo no responde.");
      expect(n?.texto).toContain(servidorSesion === "nodo" ? "sigue por los otros caminos" : "No se ha llamado");
      const antes = base();
      expect(conNodo(antes, n, SESION, "a")).toBe(antes);
    }
  });

  it("si el nodo elegido ya no está en la lista también lo dice", async () => {
    const n = await prepararNodoLlamada({ servidor: "solo-nodo", nodoId: "otro" }, [nodo], deps(servidor()));
    expect(n).toMatchObject({ invitacion: null, soloNodo: true });
    expect(n?.texto).toContain("ya no está en tu lista");
  });
});

describe("quien contesta", () => {
  it("la invitación viaja en el adjunto del chat y en el timbre de la neurona; una rota o ausente se ignora", () => {
    const inv = invitar("nodo");
    const adjunto = crearAdjuntoLlamada("audio", SESION);
    const timbre = { tipo: "audio", via: "sistema-llamadas", sesion: SESION };
    expect(adjuntoLlamadaDe({ ...adjunto, nodo: { ...inv, extra: 1 } })?.nodo).toEqual(inv);
    expect(leerLlamada({ ...timbre, nodo: { ...inv, extra: 1 } })?.nodo).toEqual(inv);
    for (const nodoRoto of [undefined, "x", { ...inv, u: "http://ejemplo.com" }]) {
      expect(adjuntoLlamadaDe({ ...adjunto, nodo: nodoRoto })).toEqual(adjunto);
      expect(leerLlamada({ ...timbre, nodo: nodoRoto })).toEqual(timbre);
    }
  });

  it("sin invitación (versión anterior) contesta por los caminos de siempre", async () => {
    const f = servidor();
    expect(await nodoDeInvitacion(undefined, deps(f))).toBeNull();
    expect(f).not.toHaveBeenCalled();
  });

  it("usa la misma sala y el TURN del nodo, sin pedir otro pase", async () => {
    const f = servidor();
    const inv = invitar("solo-nodo");
    const n = await nodoDeInvitacion(inv, deps(f));
    expect(n).toMatchObject({ invitacion: inv, soloNodo: true, iceServers: [TURN] });
    expect(f.mock.calls.some(([u]) => String(u).endsWith("/v1/pase"))).toBe(false);
    expect(conNodo(base(), n, SESION, "b").tema).toBeNull();
  });

  it("distingue un nodo sin TURN de uno que no contesta o que la web no puede usar", async () => {
    expect((await nodoDeInvitacion(invitar("nodo"), deps(servidor(false))))?.invitacion).not.toBeNull();
    const caido = vi.fn<typeof fetch>(async () => { throw new Error("sin red"); });
    expect(await nodoDeInvitacion(invitar("solo-nodo"), deps(caido))).toMatchObject({ invitacion: null, soloNodo: true, texto: expect.stringContaining("No se ha entrado") });
    const enCasa = await nodoDeInvitacion({ ...invitar("nodo"), u: "http://caja.local:8788" }, deps(servidor()));
    expect(enCasa).toMatchObject({ invitacion: null, texto: expect.stringContaining("hace falta https") });
  });
});
