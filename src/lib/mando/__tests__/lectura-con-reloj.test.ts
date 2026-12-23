import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { edadesDeLecturas, lecturaConReloj } from "../lectura-con-reloj";

const OPC = { frescoMs: 1_000, topeMs: 4_000, abandonoMs: 60_000 };
const nunca = () => new Promise<never>(() => {});
let n = 0;
let nombre = "";

beforeEach(() => {
    vi.useFakeTimers({ now: 1_000_000 });
    nombre = `prueba-${(n += 1)}`;
});
afterEach(() => vi.useRealTimers());

describe("lecturaConReloj", () => {
    it("la primera vez espera el dato y dentro de su frescura no vuelve a leer", async () => {
        const leer = vi.fn(async () => 7);
        expect(await lecturaConReloj(nombre, leer, OPC)).toMatchObject({ estado: "medido", valor: 7, edadMs: 0 });
        vi.setSystemTime(1_000_900);
        expect(await lecturaConReloj(nombre, leer, OPC)).toMatchObject({ valor: 7, edadMs: 900 });
        expect(leer).toHaveBeenCalledTimes(1);
    });

    it("sin dato previo espera como mucho el tope y dice «sin medir», nunca 0", async () => {
        const p = lecturaConReloj(nombre, nunca, OPC);
        await vi.advanceTimersByTimeAsync(3_999);
        const listo = vi.fn();
        void p.then(listo);
        await Promise.resolve();
        expect(listo).not.toHaveBeenCalled();
        await vi.advanceTimersByTimeAsync(1);
        expect(await p).toEqual({ estado: "sin medir", valor: null, medidoEn: null, edadMs: null });
    });

    it("con dato pasado responde al momento con su edad y refresca por detrás", async () => {
        await lecturaConReloj(nombre, async () => "viejo", OPC);
        vi.setSystemTime(1_030_000);
        let soltar: (v: string) => void = () => {};
        const lento = () => new Promise<string>((r) => (soltar = r));
        expect(await lecturaConReloj(nombre, lento, OPC)).toMatchObject({ valor: "viejo", edadMs: 30_000 });
        soltar("nuevo");
        await vi.advanceTimersByTimeAsync(0);
        expect(await lecturaConReloj(nombre, nunca, OPC)).toMatchObject({ valor: "nuevo", edadMs: 0 });
    });

    it("una sola lectura en vuelo por nombre; otro nombre no espera", async () => {
        const leer = vi.fn(nunca);
        const juntas = [lecturaConReloj(nombre, leer, OPC), lecturaConReloj(nombre, leer, OPC)];
        expect(await lecturaConReloj(`${nombre}-otra`, async () => 1, OPC)).toMatchObject({ valor: 1 });
        await vi.advanceTimersByTimeAsync(4_000);
        await Promise.all(juntas);
        expect(leer).toHaveBeenCalledTimes(1);
    });

    it("abandona la que no vuelve, y si vuelve tarde no pisa a la más nueva", async () => {
        let tarde: (v: string) => void = () => {};
        const primera = lecturaConReloj(nombre, () => new Promise<string>((r) => (tarde = r)), OPC);
        await vi.advanceTimersByTimeAsync(4_000);
        await primera;
        vi.setSystemTime(1_060_001);
        expect(await lecturaConReloj(nombre, async () => "nueva", OPC)).toMatchObject({ valor: "nueva" });
        tarde("tardía");
        await vi.advanceTimersByTimeAsync(0);
        expect(await lecturaConReloj(nombre, nunca, OPC)).toMatchObject({ valor: "nueva" });
    });

    it("un fallo no borra lo último bueno y la siguiente llamada reintenta", async () => {
        const falla = vi.fn(async () => {
            throw new Error("sin disco");
        });
        expect((await lecturaConReloj(nombre, falla, OPC)).estado).toBe("sin medir");
        await lecturaConReloj(nombre, async () => 3, OPC);
        vi.setSystemTime(1_005_000);
        await lecturaConReloj(nombre, falla, OPC);
        await vi.advanceTimersByTimeAsync(0);
        expect(await lecturaConReloj(nombre, falla, OPC)).toMatchObject({ valor: 3, edadMs: 5_000 });
        expect(falla).toHaveBeenCalledTimes(3);
    });
});

it("edadesDeLecturas cuenta la edad al responder y distingue «sin medir»", () => {
    expect(edadesDeLecturas({ obras: 400, agentesA1: null }, 1_000)).toEqual({
        obras: { estado: "medido", edadMs: 600 },
        agentesA1: { estado: "sin medir", edadMs: null },
    });
});

it("los medidores leen obras, agentesA1 y agentesNube cada una con su reloj", () => {
    const ruta = readFileSync(path.join(process.cwd(), "src/app/api/mando/medidores/route.ts"), "utf8");
    for (const f of ["obras", "agentesA1", "agentesNube"]) expect(ruta).toContain(`lecturaConReloj("${f}"`);
});
