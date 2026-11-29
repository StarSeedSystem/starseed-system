/** PRU1128A · el sondeo ligero sin serie armada atiende una orden `prueba-control` y NUNCA una de llamada. */
import { describe, expect, it } from "vitest";
import { ActorBanco, type DepsActor } from "../actor";

const T0 = Date.parse("2026-11-28T10:00:00Z");
const TABLETA = "aaaa0002-0000-4000-8000-000000000003";

function ordenPrueba() {
    return {
        v: 1,
        tipo: "prueba-control",
        id: "prueba-ctrl-001",
        origen: "origen-test",
        destino: "b".repeat(64),
        duracion_ms: 60_000,
        fuente: "auto",
        caduca_ms: T0 + 300_000,
    };
}

function ordenDeLlamada() {
    return {
        v: 1,
        serie: "s20261128-1000",
        n: 1,
        escenario: "corte-ip-vuelve",
        para: TABLETA,
        tipo: "video",
        medio: "auto",
        guion: [],
        dur_s: 60,
        caduca: new Date(T0 + 120_000).toISOString(),
    };
}

function mundo(orden: unknown) {
    const marcas: string[] = [];
    const locales: string[] = [];
    const remotas: string[] = [];
    const resultados: Array<{ ok: boolean; motivo: string }> = [];
    const deps: DepsActor = {
        ahora: () => T0,
        dormir: async () => undefined,
        leer: async () => ({ orden, calma: null }),
        marcar: (d) => marcas.push(`banco ${d}`),
        tableta: () => ({
            orden: async (nombre) => {
                remotas.push(nombre);
                return { tipo: "respuesta", nonce: "x", ok: true, motivo: "ok" };
            },
        }),
        local: async (nombre) => {
            locales.push(nombre);
            return {};
        },
        escribirResultado: async (_id, resultado) => {
            resultados.push(resultado);
        },
        crearSesionHacia: () => ({ orden: async () => ({ tipo: "respuesta", nonce: "x", ok: true, motivo: "ok" }) }),
    };
    return { deps, marcas, locales, remotas, resultados };
}

describe("PRU1128A · vueltaPrueba sin serie armada", () => {
    it("atiende una orden prueba-control y escribe el resultado", async () => {
        const m = mundo(ordenPrueba());
        const a = new ActorBanco(m.deps);
        expect(a.estado()).toBeNull();

        expect(await a.vueltaPrueba()).toBe("prueba-aceptada");
        expect(m.resultados).toEqual([{ ok: true, motivo: "aceptada" }]);
        expect(m.marcas.some((x) => x.includes("prueba-control fin"))).toBe(true);
    });

    it("no ejecuta una orden de llamada cuando la serie no está armada", async () => {
        const m = mundo(ordenDeLlamada());
        const a = new ActorBanco(m.deps);

        expect(await a.vueltaPrueba()).toBe("sin-orden-prueba");
        expect(m.locales).toEqual([]);
        expect(m.remotas).toEqual([]);
        expect(m.resultados).toEqual([]);
        expect(m.marcas).toEqual([]);
    });

    it("la misma orden de prueba no se ejecuta dos veces", async () => {
        const m = mundo(ordenPrueba());
        const a = new ActorBanco(m.deps);

        expect(await a.vueltaPrueba()).toBe("prueba-aceptada");
        expect(await a.vueltaPrueba()).toBe("sin-orden-prueba");
        expect(m.resultados).toHaveLength(1);
    });
});
