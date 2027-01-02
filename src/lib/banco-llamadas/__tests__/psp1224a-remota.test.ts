/** PSP1224A · pedir una prueba a otra neurona: se acepta una vez, aguanta cortes y no pierde el resultado. */
import { describe, expect, it } from "vitest";
import { leerOrdenMalla, type OrdenMalla } from "../ordenes-malla";
import { delegarPrueba, PruebasRemotas, type DepsPruebasRemotas, type FichaPrueba, type FinPrueba, type RespuestaCorta } from "../prueba-remota";

const YO = "11111111-1111-4111-8111-111111111111";
const OTRA = "22222222-2222-4222-8222-222222222222";
const orden = (x: Record<string, unknown> = {}) => ({ v: 1, tipo: "prueba-mensaje", id: "p-1", origen: "direccion", destino: OTRA, desde: YO, caduca_ms: 1_000, ...x });

function armar(x: Partial<DepsPruebasRemotas> = {}) {
    let acabar: (r: FinPrueba) => void = () => undefined;
    const corridas: string[] = [];
    const disco: { l: FichaPrueba[] } = { l: [] };
    const p = new PruebasRemotas({
        ahora: () => 0,
        soyYo: (n) => n === YO,
        enLlamada: async () => false,
        ejecutar: (o) => {
            corridas.push(o.id);
            return new Promise((r) => (acabar = r));
        },
        leerGuardadas: () => disco.l,
        guardar: (l) => void (disco.l = l),
        ...x,
    });
    return { p, corridas, disco, acabar: (r: FinPrueba) => acabar(r) };
}
const vaciar = () => new Promise((r) => setTimeout(r, 0));

describe("PruebasRemotas", () => {
    it("acepta, corre una sola vez y guarda el resultado", async () => {
        const a = armar();
        expect((await a.p.aceptar(orden())).estado).toBe("en-marcha");
        expect((await a.p.aceptar(orden())).estado).toBe("en-marcha"); // la respuesta se perdió y la repiten
        await expect(a.p.aceptar(orden({ id: "p-2" }))).rejects.toThrow("ocupada");
        a.acabar({ ok: true, motivo: "ok", linea: "prueba-fin …" });
        await vaciar();
        expect(a.p.leer("p-1")).toMatchObject({ estado: "terminada", ok: true, linea: "prueba-fin …" });
        await a.p.aceptar(orden());
        expect(a.corridas).toEqual(["p-1"]);
    });
    it("dos a la vez: solo entra una", async () => {
        const a = armar();
        const r = await Promise.allSettled([a.p.aceptar(orden()), a.p.aceptar(orden({ id: "p-2" }))]);
        expect(r.map((x) => x.status)).toEqual(["fulfilled", "rejected"]);
    });
    it("no la acepta: sin desde, para otra, caducada o en llamada (y después sigue libre)", async () => {
        const a = armar();
        await expect(a.p.aceptar(orden({ desde: undefined }))).rejects.toThrow("orden-no-valida");
        await expect(a.p.aceptar(orden({ desde: OTRA, destino: YO }))).rejects.toThrow("destino-distinto");
        await expect(a.p.aceptar(orden({ caduca_ms: 0 }))).rejects.toThrow("orden-caducada");
        let ocupada = true;
        const b = armar({ enLlamada: async () => ocupada });
        await expect(b.p.aceptar(orden())).rejects.toThrow("en-llamada");
        ocupada = false;
        expect((await b.p.aceptar(orden())).estado).toBe("en-marcha");
    });
    it("recargar la página a mitad: «interrumpida», no «en marcha» para siempre", () => {
        const a = armar({ leerGuardadas: () => [{ id: "p-1", estado: "en-marcha" }] });
        expect(a.p.leer("p-1").estado).toBe("interrumpida");
        expect(a.p.leer("p-9").estado).toBe("no-consta");
    });
    it("si la prueba revienta, queda terminada con el error", async () => {
        const a = armar({ ejecutar: async () => Promise.reject(new TypeError("x")) });
        await a.p.aceptar(orden());
        await vaciar();
        expect(a.p.leer("p-1")).toMatchObject({ estado: "terminada", ok: false, motivo: "error-TypeError" });
    });
});

describe("delegarPrueba", () => {
    const o = leerOrdenMalla(orden()) as OrdenMalla;
    function io(respuestas: RespuestaCorta[]) {
        let t = 0;
        const pedidas: string[] = [];
        return {
            pedidas,
            orden: async (n: string) => {
                pedidas.push(n);
                return respuestas.length > 1 ? respuestas.shift()! : respuestas[0];
            },
            ahora: () => t,
            dormir: async (ms: number) => void (t += ms),
        };
    }
    it("aguanta una pausa y un corte del enlace y trae la línea", async () => {
        const x = io([
            { ok: false, motivo: "pausa-local" },
            { ok: true, resultado: { estado: "en-marcha" } },
            { ok: true, resultado: { estado: "en-marcha" } },
            { ok: false, motivo: "sin-enlace" },
            { ok: false, motivo: "sin-clave-cifrado" },
            { ok: true, resultado: { estado: "terminada", ok: true, motivo: "ok", linea: "L" } },
        ]);
        expect(await delegarPrueba(o, x)).toEqual({ ok: true, motivo: "ok", linea: "L" });
        expect(x.pedidas.filter((n) => n === "prueba-malla")).toHaveLength(2);
    });
    it("un «no» de verdad no se repite", async () => {
        const x = io([{ ok: false, motivo: "no-autorizado" }]);
        expect(await delegarPrueba(o, x)).toEqual({ ok: false, motivo: "desde-no-autorizado" });
        expect(x.pedidas).toHaveLength(1);
    });
    it("sin enlace siempre: se rinde; interrumpida: lo dice", async () => {
        expect((await delegarPrueba(o, io([{ ok: false, motivo: "sin-enlace" }]))).motivo).toBe("desde-sin-enlace");
        expect((await delegarPrueba(o, io([{ ok: true, resultado: { estado: "interrumpida" } }]))).motivo).toBe("desde-interrumpida");
        expect((await delegarPrueba(o, io([{ ok: true, resultado: { estado: "en-marcha" } }]))).motivo).toBe("tiempo-agotado");
    });
});
