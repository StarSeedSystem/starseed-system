import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { lecturaConReloj, type LecturaConRelojResultado } from "@/lib/mando/lectura-con-reloj";

beforeEach(() => {
    vi.useFakeTimers();
});
afterEach(() => {
    vi.useRealTimers();
});

describe("lecturaConReloj", () => {
    it("sin dato previo, espera topeMs y devuelve 'sin medir' con edad", async () => {
        let resolver: ((v: string) => void) | null = null;
        const leer = vi.fn(
            () =>
                new Promise<string>((res) => {
                    resolver = res;
                }),
        );
        let reloj = 1_000;
        const r = lecturaConReloj("test", leer, { frescoMs: 15_000, topeMs: 5_000, abandonoMs: 30_000 }, () => reloj);

        const promesa = r.obtener();
        reloj += 5_100;
        await vi.advanceTimersByTimeAsync(5_100);
        const resultado = await promesa;

        expect(leer).toHaveBeenCalledTimes(1);
        expect(resultado.datos).toBe("sin medir");
        expect(resultado.edadMs).toBeGreaterThanOrEqual(5_000);
        expect(resultado.obsoleto).toBe(true);
    });

    it("con dato previo fresco, devuelve el dato sin llamar a leer", async () => {
        const leer = vi.fn().mockResolvedValue("nuevo");
        let reloj = 1_000;
        const r = lecturaConReloj("test", leer, { frescoMs: 15_000, topeMs: 5_000, abandonoMs: 30_000 }, () => reloj);

        r.sembrar("previo", 1_000);
        const r1 = await r.obtener();
        expect(r1).toMatchObject({ datos: "previo", obsoleto: false });
        expect(leer).not.toHaveBeenCalled();

        reloj += 5_000;
        const r2 = await r.obtener();
        expect(r2).toMatchObject({ datos: "previo", obsoleto: false });
        expect(leer).not.toHaveBeenCalled();
    });

    it("dato rancio y lectura lenta: devuelve el viejo con obsoleto y actualiza en fondo", async () => {
        let resolver: ((v: string) => void) | null = null;
        const leer = vi
            .fn<() => Promise<string>>()
            .mockResolvedValueOnce("primero")
            .mockImplementation(
                () =>
                    new Promise<string>((res) => {
                        resolver = res;
                    }),
            );
        let reloj = 1_000;
        const r = lecturaConReloj("test", leer, { frescoMs: 15_000, topeMs: 5_000, abandonoMs: 30_000 }, () => reloj);

        const primero = await r.obtener();
        expect(primero).toMatchObject({ datos: "primero", obsoleto: false });

        reloj += 20_000; // rancio
        const espera = r.obtener();
        reloj += 5_100;
        await vi.advanceTimersByTimeAsync(5_100); // tope vencido
        const viejo = await espera;
        expect(viejo).toMatchObject({ datos: "primero", obsoleto: true, edadMs: expect.any(Number) });
        expect(leer).toHaveBeenCalledTimes(2);

        // Cuando la lectura acaba, actualiza
        resolver!("segundo");
        await vi.advanceTimersByTimeAsync(0);
        reloj += 100;
        const nuevo = await r.obtener();
        expect(nuevo).toMatchObject({ datos: "segundo", obsoleto: false });
    });

    it("una sola lectura en vuelo por nombre", async () => {
        const resolver: Array<(v: string) => void> = [];
        const leer = vi.fn(
            () =>
                new Promise<string>((res) => {
                    resolver.push(res);
                }),
        );
        let reloj = 1_000;
        const r = lecturaConReloj("test", leer, { frescoMs: 1_000, topeMs: 5_000, abandonoMs: 30_000 }, () => reloj);

        // Sin sembrar: no hay dato previo, debe llamar a leer
        const p1 = r.obtener();
        const p2 = r.obtener();
        const p3 = r.obtener();

        await vi.advanceTimersByTimeAsync(0);
        expect(leer).toHaveBeenCalledTimes(1);

        resolver[0]!("resultado");
        await vi.advanceTimersByTimeAsync(0);

        const [r1, r2, r3] = await Promise.all([p1, p2, p3]);
        expect(r1.datos).toBe("resultado");
        expect(r2.datos).toBe("resultado");
        expect(r3.datos).toBe("resultado");
    });

    it("abandona lectura que no vuelve tras abandonoMs", async () => {
        const leer = vi.fn(() => new Promise<string>(() => {})); // nunca resuelve
        let reloj = 1_000;
        const r = lecturaConReloj("test", leer, { frescoMs: 1_000, topeMs: 5_000, abandonoMs: 10_000 }, () => reloj);

        // Sembrar dato VIEJO (más de frescoMs)
        r.sembrar("semilla", 1_000 - 10_000);
        const p1 = r.obtener();
        reloj += 5_100;
        await vi.advanceTimersByTimeAsync(5_100); // tope
        const r1 = await p1;
        expect(r1).toMatchObject({ datos: "semilla", obsoleto: true });
        expect(leer).toHaveBeenCalledTimes(1);

        // Avanzar más allá de abandonoMs (10_000 desde inicio de lectura = 1_000)
        reloj = 12_000; // 11_000 desde inicio de lectura > abandonoMs
        const p2 = r.obtener();
        reloj += 5_100;
        await vi.advanceTimersByTimeAsync(5_100); // tope
        const r2 = await p2;
        expect(r2).toMatchObject({ datos: "semilla", obsoleto: true });
        expect(leer).toHaveBeenCalledTimes(2);

        // Nueva llamada: la lectura anterior ya pasó abandonoMs, debe arrancar otra
        reloj = 23_000; // bien pasado abandonoMs de la segunda lectura (inicio 12_000)
        const p3 = r.obtener();
        await vi.advanceTimersByTimeAsync(0);
        expect(leer).toHaveBeenCalledTimes(3);
    });

    it("si leer rechaza, conserva el último bueno y permite reintentar", async () => {
        const leer = vi
            .fn<() => Promise<string>>()
            .mockResolvedValueOnce("bueno")
            .mockRejectedValueOnce(new Error("caído"))
            .mockResolvedValueOnce("recuperado");
        let reloj = 1_000;
        const r = lecturaConReloj("test", leer, { frescoMs: 1_000, topeMs: 5_000, abandonoMs: 30_000 }, () => reloj);

        const bueno = await r.obtener();
        expect(bueno.datos).toBe("bueno");

        reloj += 1_100; // pasa frescoMs
        await vi.advanceTimersByTimeAsync(1_100);
        const trasFallo = await r.obtener();
        expect(trasFallo).toMatchObject({ datos: "bueno", obsoleto: true });
        expect(leer).toHaveBeenCalledTimes(2);

        reloj += 1_100;
        await vi.advanceTimersByTimeAsync(1_100);
        const recuperado = await r.obtener();
        expect(recuperado).toMatchObject({ datos: "recuperado", obsoleto: false });
        expect(leer).toHaveBeenCalledTimes(3);
    });

    it("sembrar con timestamp posterior no pisa dato vivo más nuevo", async () => {
        let resolver: ((v: string) => void) | null = null;
        const leer = vi
            .fn<() => Promise<string>>()
            .mockImplementationOnce(
                () =>
                    new Promise<string>((res) => {
                        resolver = res;
                    }),
            )
            .mockResolvedValueOnce("en-vivo");
        let reloj = 10_000;
        const r = lecturaConReloj("test", leer, { frescoMs: 15_000, topeMs: 5_000, abandonoMs: 30_000 }, () => reloj);

        // Semilla de hace 30 s (> frescoMs): dispara refresco en fondo, pero devuelve al vencer tope
        // Como la semilla es más vieja que frescoMs, al vencer tope se marca obsoleto
        r.sembrar("semilla-disco", 10_000 - 30_000);
        const p1 = r.obtener();
        reloj += 5_100;
        await vi.advanceTimersByTimeAsync(5_100);
        const res = await p1;
        expect(res).toMatchObject({ datos: "semilla-disco", obsoleto: true });
        expect(leer).toHaveBeenCalledTimes(1);

        // La lectura en fondo termina y actualiza a "en-vivo"
        resolver!("en-vivo");
        await vi.advanceTimersByTimeAsync(0);
        reloj = 11_600;
        const r2 = await r.obtener();
        expect(r2.datos).toBe("en-vivo");

        // Si alguien siembra tarde con timestamp muy viejo, NO pisa el valor vivo
        r.sembrar("vieja-disco", 1);
        expect((await r.obtener()).datos).toBe("en-vivo");
    });

    it("edadMs refleja la antigüedad del dato devuelto", async () => {
        let resolver: ((v: string) => void) | null = null;
        const leer = vi
            .fn<() => Promise<string>>()
            .mockResolvedValueOnce("primero")
            .mockImplementation(
                () =>
                    new Promise<string>((res) => {
                        resolver = res;
                    }),
            );
        let reloj = 1_000;
        const r = lecturaConReloj("test", leer, { frescoMs: 15_000, topeMs: 5_000, abandonoMs: 30_000 }, () => reloj);

        await r.obtener();
        reloj += 20_000;
        const espera = r.obtener();
        reloj += 5_100;
        await vi.advanceTimersByTimeAsync(5_100);
        const viejo = await espera;

        expect(viejo.edadMs).toBeGreaterThanOrEqual(20_000);
        expect(viejo.edadMs).toBeLessThanOrEqual(26_000);
    });

    it("distintas instancias por nombre no se pisan", async () => {
        const leer1 = vi.fn().mockResolvedValue("dato1");
        const leer2 = vi.fn().mockResolvedValue("dato2");
        let reloj = 1_000;
        const r1 = lecturaConReloj("medidor1", leer1, { frescoMs: 15_000, topeMs: 5_000, abandonoMs: 30_000 }, () => reloj);
        const r2 = lecturaConReloj("medidor2", leer2, { frescoMs: 15_000, topeMs: 5_000, abandonoMs: 30_000 }, () => reloj);

        await r1.obtener();
        await r2.obtener();
        expect(leer1).toHaveBeenCalledTimes(1);
        expect(leer2).toHaveBeenCalledTimes(1);

        reloj += 20_000;
        await r1.obtener();
        await r2.obtener();
        expect(leer1).toHaveBeenCalledTimes(2);
        expect(leer2).toHaveBeenCalledTimes(2);
    });
});
