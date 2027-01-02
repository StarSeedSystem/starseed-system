/**
 * Lo que una persona acaba de pedir no espera detrás de las lecturas de fondo (PRB0102A).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GESTO_MS, RAFAGA, URGENTES_MAX, crearGuardian, type Guardian } from "../guardian";

const REST = "https://proyecto.supabase.co/rest/v1";
let g: Guardian;
let gesto = 0;
let red: ReturnType<typeof vi.fn>;
const pedir = (ruta: string) => { void g.fetch(`${REST}/${ruta}`).catch(() => undefined); };
const salidas = (ruta: string) => red.mock.calls.filter(([u]) => String(u).includes(`/${ruta}`)).length;
const llenar = () => { for (let i = 0; i < RAFAGA + 20; i++) pedir(`fondo?i=eq.${i}`); };

beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2027-01-02T07:00:00Z") });
  gesto = 0;
  red = vi.fn(() => Promise.resolve(new Response("[]", { status: 200 })));
  g = crearGuardian({ red: red as never, avisar: () => undefined, ultimoGesto: () => gesto });
});
afterEach(() => { g.cerrar(); vi.useRealTimers(); });

describe("lecturas tras un gesto", () => {
  it("salen al momento aunque haya cola; sin gesto, esperan", () => {
    llenar();
    pedir("memorias");
    expect(salidas("memorias")).toBe(0);
    gesto = Date.now();
    pedir("ficha");
    expect(salidas("ficha")).toBe(1);
  });

  it("si lo pedido ya esperaba en la cola, sale entonces y una sola vez", async () => {
    llenar();
    pedir("memorias");
    gesto = Date.now();
    pedir("memorias");
    expect(salidas("memorias")).toBe(1);
    await vi.advanceTimersByTimeAsync(50_000);
    expect(salidas("memorias")).toBe(1);
  });

  it("un gesto viejo no cuenta", () => {
    llenar();
    gesto = Date.now() - GESTO_MS - 1;
    pedir("ficha");
    expect(salidas("ficha")).toBe(0);
  });

  it("teclear sin parar no abre la puerta: hay un cupo, y lo de fondo cede a cambio", async () => {
    llenar();
    gesto = Date.now();
    for (let i = 0; i < URGENTES_MAX + 10; i++) pedir(`buscar?q=eq.${i}`);
    expect(salidas("buscar")).toBe(URGENTES_MAX);
    const antes = red.mock.calls.length;
    await vi.advanceTimersByTimeAsync((URGENTES_MAX - 1) * 1000);
    expect(red.mock.calls.length).toBe(antes);
  });
});
