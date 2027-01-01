// @vitest-environment jsdom
/** INT1222-AD · Cortes que vienen del router: se ven en el registro de macOS, se avisa una vez y se dice cómo arreglarlo. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createRequire } from "node:module";
import { iniciarPuertaMalla } from "@/lib/malla/puerta/servicio";
import type { PostLocal } from "@/lib/malla/puerta/puente-local";
import { nodosDeLaCuenta, revisarCorte } from "../avisos-antenas";
import { sanearCortes, sugerirAntenas, type NodoConAntenas } from "../sugerencias-antenas";

const avisos = vi.hoisted(() => [] as { title: string }[]);
const MAC = vi.hoisted(() => ({ so: "darwin", antenas: [{ daInternet: true, emite: null, aLaVez: null }], cables: [] }));
vi.mock("@/lib/notifications/app-notify", () => ({ notifyFromApp: (a: { title: string }) => avisos.push(a) }));
vi.mock("@/lib/neurons/neurons", () => ({ listNeurons: async () => [{ id: "yo", name: "MaggaBook", capabilities: {} }], thisDeviceId: () => "yo" }));
vi.mock("@/lib/malla/puerta/puente-local", async (o) => ({ ...(await o<object>()), postLocalPorDefecto: () => async () => ({ ok: true, json: async () => MAC }) }));

const { cambiosWifi } = createRequire(import.meta.url)("../../../../../native/servidor-local/puerta.cjs") as {
  cambiosWifi: (so: string, ejecutar?: (p: string, a: string[], plazo?: number) => Promise<string>) => Promise<number | null>;
};

// Copiado del registro de la Mac el 2027-01-01.
const LINEA = (estado: string) => `2027-01-01 12:13:47.890 Df kernel[0:18f1] () 034207.016916 wlan0.A[2320] [dk] handleRoam@977:status = ${estado}, reason = 11 roamed due to BTM Request, flags = 0x0, authtype = 0, addr = 00:00:00:00:00:00\n`;
const CABECERA = "Timestamp               Ty Process[PID:TID]\n";
const FALLIDO = "3 failed due to no matching network found";

describe("INT1222-AD · lo que dice el registro del sistema", () => {
  it("cuenta los cambios hechos, no los intentados", async () => {
    expect(await cambiosWifi("darwin", async () => CABECERA + LINEA("0 ") + LINEA(FALLIDO) + LINEA(FALLIDO) + LINEA("0 "))).toBe(2);
    expect(await cambiosWifi("darwin", async () => CABECERA)).toBe(0);
  });
  it("sin permiso para leerlo, o en otro sistema, no se sabe", async () => {
    expect(await cambiosWifi("darwin", async () => "")).toBeNull();
    expect(await cambiosWifi("linux")).toBeNull();
  });
});

describe("INT1222-AD · la sugerencia", () => {
  const nodo = (x: Partial<NodoConAntenas> = {}): NodoConAntenas => ({ ...MAC, id: "yo", nombre: "MaggaBook", esEste: true, cortes: { cambios: 16, visto: 1 }, ...x });
  it("dice qué pasa y cómo se arregla en el router", () => {
    const [s] = sugerirAntenas([nodo()]);
    expect(s).toMatchObject({ id: "yo:bandas", titulo: "El router mueve a MaggaBook de banda y lo corta" });
    expect(s.texto).toContain("16 veces");
    expect(s.pasos).toHaveLength(4);
  });
  it("si internet no llega por el Wi-Fi, no tiene que ver", () => {
    expect(sugerirAntenas([nodo({ antenas: [{ daInternet: false, emite: null, aLaVez: null }] })])).toEqual([]);
  });
  it("pocos cambios son normales, y a las 24 horas se da por arreglado", () => {
    expect(sanearCortes({ cambios: 4, visto: 1000 }, 2000)).toBeNull();
    expect(sanearCortes({ cambios: null, visto: 1000 }, 2000)).toBeNull();
    expect(sanearCortes({ cambios: 5, visto: 1000 }, 2000)).toEqual({ cambios: 5, visto: 1000 });
    expect(sanearCortes({ cambios: 5, visto: 1000 }, 1000 + 24 * 3600_000)).toBeNull();
  });
});

describe("INT1222-AD · después de un corte", () => {
  beforeEach(() => (window.localStorage.clear(), void (avisos.length = 0)));
  const responde = (cuerpo: unknown, ok = true) => (async () => ({ ok, json: async () => cuerpo })) as unknown as PostLocal;
  it("avisa en el momento, una sola vez, y queda en la tarjeta", async () => {
    expect(await revisarCorte(responde({ cambios: 16 }))).toHaveLength(1);
    expect(await revisarCorte(responde({ cambios: 20 }))).toEqual([]);
    expect(avisos.map((a) => a.title)).toEqual(["El router mueve a MaggaBook de banda y lo corta"]);
    expect((await nodosDeLaCuenta())[0].cortes?.cambios).toBe(20);
  });
  it("si no fue el router, o la app es anterior, no dice nada", async () => {
    for (const post of [responde({ cambios: 1 }), responde({ cambios: null }), responde({}), responde({}, false)]) expect(await revisarCorte(post)).toEqual([]);
    expect(avisos).toEqual([]);
  });
  it("se mira al perder internet, no antes, y no en cada corte", async () => {
    let hay = true;
    let sondas = 0;
    const pedidos: string[] = [];
    const post = (async (accion: string) => (pedidos.push(accion), accion === "pendientes" ? new Promise(() => undefined) : { ok: true, json: async () => ({}) })) as unknown as PostLocal;
    const transporte = { yo: () => "a", vecinos: () => [], enviar: async () => true, alRecibir: () => () => undefined };
    const parar = iniciarPuertaMalla({ transporte, yo: "a", esNativo: true, post, sonda: async () => (sondas++, { conInternet: hay, latenciaMs: null }), publico: async () => null });
    const vuelta = async () => {
      const n = sondas;
      window.dispatchEvent(new Event("online"));
      await vi.waitFor(() => expect(sondas).toBeGreaterThan(n), 40_000);
      await new Promise((r) => setTimeout(r, 60));
    };
    const miradas = () => pedidos.filter((a) => a === "cambios-wifi").length;
    await vi.waitFor(() => expect(sondas).toBe(1), 40_000);
    await vuelta();
    expect(miradas()).toBe(0);
    for (const x of [false, false, true, false, false]) {
      hay = x;
      await vuelta();
    }
    await vi.waitFor(() => expect(miradas()).toBe(1), 40_000);
    parar();
  }, 120_000);
});
