import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RealtimeClient } from "@supabase/realtime-js";
import { estadoDelToken, mantenerTokenVivo, ponerTokenVigente } from "@/lib/sync/token-canal";

const jwt = (exp: number) => ["x", btoa(JSON.stringify({ exp })), "y"].join(".");

/** El socket REAL de la librería (sin conectar) y una sesión que se renueva sola al leerla. */
function montar() {
    let vigente = jwt(1000);
    const oyentes: Array<(e: string) => void> = [];
    const realtime = new RealtimeClient("wss://prueba.local/realtime/v1", {
        params: { apikey: "prueba" },
        accessToken: async () => vigente,
    });
    const cliente = { realtime, auth: { onAuthStateChange: (cb: (e: string) => void) => oyentes.push(cb) } };
    const valor = () => (realtime as unknown as { accessTokenValue: string }).accessTokenValue;
    const fijo = () => (realtime as unknown as { _isManualToken(): boolean })._isManualToken();
    return { cliente, realtime, valor, fijo, renovar: (t: string) => { vigente = t; }, avisar: (e: string) => oyentes.forEach((f) => f(e)) };
}

describe("token del tiempo real", () => {
    beforeEach(() => { vi.useFakeTimers(); });
    afterEach(() => { vi.useRealTimers(); });

    it("un token fijado se queda viejo; ponerTokenVigente lo cambia por el de la sesión", async () => {
        const m = montar();
        await m.realtime.setAuth(jwt(1000));
        m.renovar(jwt(5000));
        expect(m.fijo()).toBe(true);
        expect(m.valor()).toBe(jwt(1000));
        await ponerTokenVigente(m.cliente);
        expect(m.valor()).toBe(jwt(5000));
        expect(m.fijo()).toBe(false);
    });

    it("tras SIGNED_IN o TOKEN_REFRESHED el latido vuelve a poder renovarlo", async () => {
        for (const evento of ["SIGNED_IN", "TOKEN_REFRESHED"]) {
            const m = montar();
            mantenerTokenVivo(m.cliente);
            await m.realtime.setAuth(jwt(1000));
            m.avisar(evento);
            await vi.advanceTimersByTimeAsync(1);
            expect(m.fijo()).toBe(false);
        }
    });

    it("no rechaza ni se cuelga si la sesión falla o no contesta", async () => {
        await ponerTokenVigente(null);
        await ponerTokenVigente({ realtime: { setAuth: () => Promise.reject(new Error("sin red")) } });
        const p = ponerTokenVigente({ realtime: { setAuth: () => new Promise(() => undefined) } });
        await vi.advanceTimersByTimeAsync(8_000);
        await p;
    });

    it("dice si caducó sin enseñar el token", () => {
        const c = { realtime: { accessTokenValue: jwt(1000) } };
        expect(estadoDelToken(c, 400_000)).toBe("vale=600s");
        expect(estadoDelToken(c, 1_090_000)).toBe("caducado-hace=90s");
        expect(estadoDelToken({ realtime: {} })).toBe("sin-token");
    });
});
