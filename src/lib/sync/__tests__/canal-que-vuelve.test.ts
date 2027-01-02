// @vitest-environment jsdom
/** PSP0102E · el canal de la cuenta que el servidor cierra vuelve a oír, sin recargar la página. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { crearVueltaCanal } from "../canal-que-vuelve";

interface Falso {
    tema: string;
    state: string;
    avisar: (e: string) => void;
    oyentes: Map<string, (m: { payload?: unknown }) => void>;
    enviados: unknown[];
}
const red = vi.hoisted(() => ({ canales: [] as unknown[] }));
const canales = red.canales as Falso[];

vi.mock("@/utils/supabase/client", () => {
    const channel = (tema: string) => {
        const c = { tema, state: "closed", avisar: () => {}, oyentes: new Map(), enviados: [] } as Falso;
        const api = Object.assign(c, {
            on: (_t: string, f: { event: string }, cb: (m: { payload?: unknown }) => void) => { c.oyentes.set(f.event, cb); return api; },
            subscribe: (cb?: (e: string) => void) => {
                c.state = "joining";
                if (cb) c.avisar = (e) => { c.state = e === "SUBSCRIBED" ? "joined" : "closed"; cb(e); };
                return api;
            },
            send: async (m: unknown) => { c.enviados.push(m); return "ok"; },
        });
        red.canales.push(api);
        return api;
    };
    return { createClient: () => ({ channel, removeChannel: () => {}, auth: { getSession: async () => ({ data: { session: null } }) } }) };
});
vi.mock("@/lib/consumo/usuario", () => ({ uidActual: async () => "u1" }));

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("crearVueltaCanal", () => {
    it("espera cada vez más, hasta un tope, y vuelve a la corta tras un canal sano", () => {
        let t = 0;
        const v = crearVueltaCanal(() => t);
        const nada = () => {};
        expect([1, 2, 3, 4, 5, 6].map(() => v.cerrado(nada))).toEqual([2000, 5000, 15000, 60000, 300000, 300000]);
        v.unido();
        t += 5_000;
        expect(v.cerrado(nada)).toBe(300000); // duró poco: sigue esperando
        v.unido();
        t += 120_000;
        expect(v.cerrado(nada)).toBe(2000);
    });

    it("solo rehace una vez y «parar» lo anula", () => {
        const v = crearVueltaCanal();
        const f = vi.fn();
        v.cerrado(f);
        v.cerrado(f);
        vi.advanceTimersByTime(10_000);
        expect(f).toHaveBeenCalledTimes(1);
        v.cerrado(f);
        v.parar();
        vi.advanceTimersByTime(600_000);
        expect(f).toHaveBeenCalledTimes(1);
    });
});

describe("canal de la cuenta", () => {
    it("tras un cierre del servidor crea otro, sigue oyendo y manda lo que esperaba", async () => {
        const rs = await import("../realtime-sync");
        const oido = vi.fn();
        rs.onAccountBroadcast("prueba", oido);
        await vi.advanceTimersByTimeAsync(10);
        expect(canales).toHaveLength(1);
        canales[0].avisar("SUBSCRIBED");
        await rs.sendAccountBroadcast("prueba", { n: 1 });
        expect(canales[0].enviados).toHaveLength(1);

        canales[0].avisar("CLOSED");
        await vi.advanceTimersByTimeAsync(2_100);
        expect(canales).toHaveLength(2);
        await rs.sendAccountBroadcast("prueba", { n: 2 }); // aún uniéndose: no se pierde ni va por REST
        expect(canales[1].enviados).toHaveLength(0);
        canales[1].avisar("SUBSCRIBED");
        await vi.advanceTimersByTimeAsync(10);
        expect(canales[1].enviados).toEqual([{ type: "broadcast", event: "prueba", payload: { n: 2 } }]);
        canales[1].oyentes.get("prueba")?.({ payload: "hola" });
        expect(oido).toHaveBeenCalledWith("hola");
    });
});
