// @vitest-environment jsdom
/** VPN1223B · Con internet propio, la app lleva su navegador por la VPN de la persona; y vuelve a soltarlo al apagarla. */
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { iniciarPuertaMalla, estadoPuerta } from "../servicio";
import type { PuenteProxy } from "../proxy-nativo";
import type { PostLocal } from "../puente-local";
import type { TransportePuerta } from "../tunel";

const solo: TransportePuerta = { yo: () => "mi-neurona", vecinos: () => [], enviar: async () => true, alRecibir: () => () => undefined };
let parar: () => void = () => undefined;
beforeEach(() => { window.localStorage.clear(); vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] }); });
afterEach(() => { parar(); vi.useRealTimers(); });

it("el puerto de la VPN llega a la app nativa sin encender los avisos de la malla", async () => {
  let vpn: Record<string, unknown> = { proxy: 4100, nombreActivo: "Oslo" };
  const post = (async (accion: string) => {
    if (accion === "tunel") return Response.json({ disponible: true, encendida: true, perfiles: [{}], ...vpn });
    return accion === "pendientes" ? new Promise<Response>(() => undefined) : Response.json({});
  }) as unknown as PostLocal;
  const pedidos: Array<Record<string, unknown> | undefined> = [];
  const puenteProxy: PuenteProxy = {
    disponible: true,
    escuchar: async () => () => undefined,
    llamar: async <T,>(_c: string, a?: Record<string, unknown>) => { pedidos.push(a); return { ok: true as const, valor: { soportado: true, aplicado: true, descargas: false, puerto: a?.puerto ?? null } as T }; },
  };
  parar = iniciarPuertaMalla({ transporte: solo, yo: "mi-neurona", esNativo: true, post, puenteProxy, sonda: async () => ({ conInternet: true, latenciaMs: 5 }), publico: async () => null });
  await vi.waitFor(async () => { await vi.advanceTimersByTimeAsync(50); expect(pedidos.at(-1)).toMatchObject({ puerto: 4100, via: "VPN «Oslo»" }); });
  expect(estadoPuerta().proxyLocal).toBeNull();
  vpn = { proxy: null, nombreActivo: null };
  await vi.advanceTimersByTimeAsync(6_000);
  for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r)); // la respuesta se lee fuera de los relojes falsos
  expect(pedidos.at(-1)).toMatchObject({ puerto: null });
});
