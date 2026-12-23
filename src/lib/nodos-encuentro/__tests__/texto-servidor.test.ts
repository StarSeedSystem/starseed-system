// @vitest-environment jsdom
/** NEN1222L · por qué servidor van de verdad las señales y los medios. */
import { createElement } from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PestanaMedio } from "@/components/llamadas/superficie/pestanas";
import type { FuenteCarriles } from "@/components/llamadas/superficie/carriles-eleccion";
import { __olvidarIce } from "@/lib/llamadas/ice";
import { guardarNodo, guardarServidorSesion } from "@/lib/nodos-encuentro/nodos";
import { caminoDePar, caminoDeServidor, lineasPorParticipante, SIN_MEDIR, textoServidor, type ServidorConocido } from "../texto-servidor";

const TURN_NODO = "turn:maggabox.local:3478?transport=udp";
const TURN_GLOBAL = "turns:turn.ejemplo.org:5349?transport=tcp";
const CONOCIDOS: ServidorConocido[] = [
  { nodo: { nombre: "Maggabox", tuyo: true }, urls: ["http://maggabox.local:8788"] },
  { urls: [TURN_GLOBAL] },
];

/** Informe de `getStats` con un par elegido. */
function informe(local: Record<string, unknown>, remoto: Record<string, unknown> = { candidateType: "host" }, par: Record<string, unknown> = {}) {
  return new Map<string, Record<string, unknown>>([
    ["T", { id: "T", type: "transport", selectedCandidatePairId: "P" }],
    ["P", { id: "P", type: "candidate-pair", state: "succeeded", nominated: true, localCandidateId: "L", remoteCandidateId: "R", ...par }],
    ["L", { id: "L", type: "local-candidate", ...local }],
    ["R", { id: "R", type: "remote-candidate", ...remoto }],
  ]);
}

describe("caminoDePar", () => {
  it("distingue el relé del nodo del relé global por la URL del servidor", () => {
    expect(caminoDePar(informe({ candidateType: "relay", url: TURN_NODO }), CONOCIDOS)).toEqual({ por: "nodo", nombre: "Maggabox", tuyo: true });
    expect(caminoDePar(informe({ candidateType: "relay", url: TURN_GLOBAL }), CONOCIDOS)).toEqual({ por: "global" });
  });

  it("un relé sin URL, desconocido o del otro lado no se atribuye a nadie", () => {
    expect(caminoDePar(informe({ candidateType: "relay" }), CONOCIDOS)).toEqual({ por: "rele" });
    expect(caminoDePar(informe({ candidateType: "relay", url: "turn:otro.ejemplo:3478" }), CONOCIDOS)).toEqual({ por: "rele" });
    expect(caminoDePar(informe({ candidateType: "host" }, { candidateType: "relay" }), CONOCIDOS)).toEqual({ por: "rele" });
  });

  it("directo solo con un par que funciona; sin él, nada", () => {
    expect(caminoDePar(informe({ candidateType: "srflx" }, { candidateType: "prflx" }), CONOCIDOS)).toEqual({ por: "directo" });
    expect(caminoDePar(informe({ candidateType: "host" }, undefined, { state: "in-progress" }), CONOCIDOS)).toBeNull();
    expect(caminoDePar(informe({}), CONOCIDOS)).toBeNull();
    expect(caminoDePar(new Map(), CONOCIDOS)).toBeNull();
  });
});

describe("caminoDeServidor", () => {
  it("con el nodo y el global en la misma máquina decide la dirección exacta; si no basta, no elige", () => {
    const juntos: ServidorConocido[] = [{ nodo: { nombre: "A1" }, urls: ["https://a1.ejemplo.org"] }, { urls: ["turn:a1.ejemplo.org:3478"] }];
    expect(caminoDeServidor("turn:a1.ejemplo.org:3478?transport=udp", juntos)).toEqual({ por: "global" });
    expect(caminoDeServidor("turn:a1.ejemplo.org:3479", juntos)).toEqual({ por: "rele" });
  });
});

describe("textoServidor", () => {
  const nodo = { tipo: "nodo", abierto: true, url: "http://maggabox.local:8788" } as const;

  it("señales por el nodo y audio directo", () => {
    expect(textoServidor({ canales: [nodo], audio: { por: "directo" } }, CONOCIDOS)).toBe("Señales por tu nodo Maggabox · audio directo entre aparatos");
  });

  it("mezcla de caminos: varios canales vivos, y audio y vídeo por sitios distintos", () => {
    const canales = [{ tipo: "local", abierto: true }, nodo, { tipo: "internet", abierto: false }] as const;
    expect(textoServidor({ canales, audio: { por: "directo" }, video: { por: "nodo", nombre: "Maggabox", tuyo: true } }, CONOCIDOS)).toBe(
      "Señales por enlace directo entre aparatos y por tu nodo Maggabox · audio directo entre aparatos · vídeo a través de tu nodo Maggabox, cifrado",
    );
    expect(textoServidor({ canales: [{ tipo: "internet", abierto: true }], audio: { por: "global" }, video: { por: "global" } }, CONOCIDOS)).toBe(
      "Señales por el servidor global de StarSeed · audio y vídeo a través del servidor global de StarSeed, cifrado",
    );
  });

  it("sin datos no afirma nada", () => {
    expect(textoServidor({ canales: [], audio: null }, CONOCIDOS)).toBe(SIN_MEDIR);
    expect(textoServidor({ canales: [{ ...nodo, abierto: false }], audio: null }, CONOCIDOS)).toBe(SIN_MEDIR);
    expect(textoServidor({ canales: [nodo], audio: null }, CONOCIDOS)).toBe("Señales por tu nodo Maggabox · audio: aún sin medir");
    expect(textoServidor({ canales: [], audio: { por: "rele" } }, CONOCIDOS)).toBe("Señales: aún sin medir · audio a través de un servidor de retransmisión, cifrado");
  });

  it("estaciones: solo señales, y el relé se nombra por su dirección", () => {
    const de = (url?: string) => textoServidor({ canales: [{ tipo: "rele", abierto: true, url }] }, CONOCIDOS);
    expect(de("wss://maggabox.local:8788")).toBe("Señales por tu nodo Maggabox");
    expect(de()).toBe("Señales por un servidor de retransmisión");
    expect(textoServidor({ canales: [{ tipo: "nodo", abierto: true }] }, [])).toBe("Señales por un nodo de encuentro");
    expect(textoServidor({ canales: [] }, CONOCIDOS)).toBe(SIN_MEDIR);
  });
});

describe("lineasPorParticipante", () => {
  it("una sola línea si coinciden; con nombre si difieren", () => {
    expect(lineasPorParticipante([{ nombre: "Ana", texto: "x" }, { nombre: "Luis", texto: "x" }])).toEqual(["x"]);
    expect(lineasPorParticipante([{ nombre: "Ana", texto: "x" }, { nombre: "Luis", texto: "y" }])).toEqual(["Ana: x", "Luis: y"]);
    expect(lineasPorParticipante([])).toEqual([]);
  });
});

describe("PestanaMedio", () => {
  afterEach(() => {
    cleanup();
    localStorage.clear();
    vi.unstubAllGlobals();
    __olvidarIce();
  });

  const canal = (tema: string) => ({ tema, conn: { suscrito: () => true } });
  const pc = (stats: unknown, connectionState = "connected") => ({ connectionState, getStats: async () => stats });
  const carril = (parId: string) => ({ parId, voz: "webrtc", video: "webrtc", pantalla: null, senal: null, datos: null, forzados: {}, texto: "", director: true });
  const abrir = (motor: Record<string, unknown>) => {
    const azar = crypto.randomUUID();
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ iceServers: [{ urls: TURN_GLOBAL, username: azar, credential: azar }], ttl: 600 })));
    const fuente = { forzarCarril: () => undefined, ...motor } as unknown as FuenteCarriles;
    render(createElement(PestanaMedio, { v: { opcionesMedio: [] } as never, a: {}, carriles: fuente }));
  };

  it("enseña lo medido con cada persona, aunque el ajuste elegido diga otra cosa", async () => {
    guardarNodo({ nombre: "Maggabox", url: "http://maggabox.local:8788", modo: "publico" });
    guardarServidorSesion("llamada", { servidor: "global" });
    const porNodo = canal("nodo:s");
    const porGlobal = canal("llamada:s");
    abrir({
      carriles: () => [carril("a"), carril("b")],
      estado: () => ({ participantes: [{ id: "a", yo: false, nombre: "Ana" }, { id: "b", yo: false, nombre: "Luis" }] }),
      canales: [porNodo, porGlobal],
      rutaPar: new Map([["a", porNodo], ["b", porGlobal]]),
      iceServers: [{ urls: TURN_NODO }],
      pares: new Map([["a", { pc: pc(informe({ candidateType: "relay", url: TURN_NODO })) }], ["b", { pc: pc(informe({ candidateType: "relay", url: TURN_GLOBAL })) }]]),
    });
    expect(await screen.findByText("Ana: Señales por tu nodo Maggabox · audio a través de tu nodo Maggabox, cifrado")).toBeTruthy();
    expect(screen.getByText("Luis: Señales por el servidor global de StarSeed · audio a través del servidor global de StarSeed, cifrado")).toBeTruthy();
  });

  it("una conexión caída no cuenta aunque su último par funcionara", async () => {
    const c = canal("directo:s");
    abrir({
      carriles: () => [carril("a")],
      estado: () => ({ participantes: [{ id: "a", yo: false, nombre: "Ana" }] }),
      canales: [c],
      rutaPar: new Map([["a", c]]),
      iceServers: [],
      pares: new Map([["a", { pc: pc(informe({ candidateType: "host" }), "disconnected") }]]),
    });
    expect(await screen.findByText("Señales por enlace directo entre aparatos · audio: aún sin medir")).toBeTruthy();
  });
});
