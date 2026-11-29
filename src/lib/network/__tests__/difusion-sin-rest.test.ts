/**
 * DIR1129C · ninguna difusión del navegador sale por REST. El 29-11 la app de la Mac gastó así 7.412 de las 26.232
 * peticiones del día (el freno diario saltó a las 12:40) y siguió gastando con el freno puesto.
 */
import { describe, expect, it, vi } from "vitest";
import { COLA_MAX, ESPERA_MAX_MS, canalDeTema, canalPuedeEmpujar, crearFetchSinDifusionRest, esDifusionRest, leerMensajes, type CanalDifusion } from "../difusion-sin-rest";

const URL_REST = "https://abc.supabase.co/realtime/v1/api/broadcast";
const cuerpo = (topic: string, event = "sig", payload: unknown = { a: 1 }) => JSON.stringify({ messages: [{ topic, event, payload, private: false }] });

function montar(canales: CanalDifusion[]) {
    let reloj = 1_000;
    const base = vi.fn(async () => new Response("base", { status: 200 }));
    const pendientes: Array<() => void> = [];
    const f = crearFetchSinDifusionRest({ base: base as unknown as typeof fetch, canales: () => canales, ahora: () => reloj, programar: (fn) => { pendientes.push(fn); } });
    return { f, base, avanzar: (ms: number) => { reloj += ms; }, tic: () => { const p = pendientes.splice(0); p.forEach((fn) => fn()); }, pendientes };
}

function canal(tema: string, state = "joined", conectado = true) {
    const send = vi.fn(async () => "ok");
    const c: CanalDifusion & { send: typeof send; state: string } = { topic: `realtime:${tema}`, subTopic: tema, state, socket: { isConnected: () => conectado }, send };
    return c;
}

describe("DIR1129C · difusión sin REST", () => {
    it("solo reconoce el POST a la ruta de difusión", () => {
        expect(esDifusionRest(URL_REST, "POST")).toBe(true);
        expect(esDifusionRest(`${URL_REST}?x=1`, "post")).toBe(true);
        expect(esDifusionRest(URL_REST, "GET")).toBe(false);
        expect(esDifusionRest("https://abc.supabase.co/rest/v1/relevo_eventos", "POST")).toBe(false);
    });

    it("lee los mensajes del cuerpo e ignora lo que no encaja", () => {
        expect(leerMensajes(cuerpo("acct:1", "e", 7))).toEqual([{ topic: "acct:1", event: "e", payload: 7 }]);
        expect(leerMensajes("no json")).toEqual([]);
        expect(leerMensajes(JSON.stringify({ messages: [{ topic: "", event: "e" }, { topic: "t" }, null, { topic: "t", event: "e" }] }))).toEqual([{ topic: "t", event: "e", payload: undefined }]);
        expect(leerMensajes(undefined)).toEqual([]);
    });

    it("un canal puede empujar solo unido y con el socket conectado", () => {
        expect(canalPuedeEmpujar(canal("t"))).toBe(true);
        expect(canalPuedeEmpujar(canal("t", "joining"))).toBe(false);
        expect(canalPuedeEmpujar(canal("t", "joined", false))).toBe(false);
        expect(canalPuedeEmpujar({ state: "joined", send: () => "ok" })).toBe(true); // sin socket a la vista, manda el estado
        expect(canalPuedeEmpujar(null)).toBe(false);
        expect(canalDeTema([canal("a"), canal("b")], "b")?.subTopic).toBe("b");
        expect(canalDeTema([{ topic: "realtime:c", send: () => "ok" }], "c")).not.toBeNull();
    });

    it("lo que no es difusión pasa tal cual al fetch de siempre", async () => {
        const { f, base } = montar([]);
        const r = await f.fetch("https://abc.supabase.co/rest/v1/tabla", { method: "GET" });
        expect(await r.text()).toBe("base");
        expect(base).toHaveBeenCalledTimes(1);
    });

    it("una difusión por REST NO sale a la red: se contesta 202 y se entrega por el socket al unirse el canal", async () => {
        const c = canal("acct:1", "joining");
        const { f, base, tic } = montar([c]);
        const r = await f.fetch(URL_REST, { method: "POST", body: cuerpo("acct:1", "sig", { n: 1 }) });
        expect(r.status).toBe(202);
        expect(base).not.toHaveBeenCalled();
        tic();
        expect(c.send).not.toHaveBeenCalled(); // aún sin unir: espera
        c.state = "joined";
        tic();
        expect(c.send).toHaveBeenCalledWith({ type: "broadcast", event: "sig", payload: { n: 1 } });
        expect(f.contadores()).toEqual({ diferidas: 1, entregadas: 1, descartadas: 0, enCola: 0 });
    });

    it("si el canal no vuelve en el plazo, el mensaje se descarta y la cola se vacía (sin bucle)", async () => {
        const c = canal("t", "errored");
        const { f, base, tic, avanzar, pendientes } = montar([c]);
        await f.fetch(URL_REST, { method: "POST", body: cuerpo("t") });
        tic();
        avanzar(ESPERA_MAX_MS);
        tic();
        expect(c.send).not.toHaveBeenCalled();
        expect(f.contadores()).toMatchObject({ descartadas: 1, enCola: 0 });
        expect(pendientes.length).toBe(0); // nada más programado
        expect(base).not.toHaveBeenCalled();
    });

    it("la cola está acotada: se quedan los más nuevos", async () => {
        const { f } = montar([]);
        for (let i = 0; i < COLA_MAX + 5; i++) await f.fetch(URL_REST, { method: "POST", body: cuerpo("t", "e", i) });
        expect(f.contadores()).toMatchObject({ diferidas: COLA_MAX + 5, descartadas: 5, enCola: COLA_MAX });
    });

    it("un canal de otro tema no recibe el mensaje", async () => {
        const otro = canal("otro");
        const { f, tic } = montar([otro]);
        await f.fetch(URL_REST, { method: "POST", body: cuerpo("mio") });
        tic();
        expect(otro.send).not.toHaveBeenCalled();
        expect(f.contadores().enCola).toBe(1);
    });
});
