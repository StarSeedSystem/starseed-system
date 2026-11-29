/** PRU1128A · test (iii): sondeo ligero de prueba-control SIN serie armada.
 * Verifica que el sondeo cada 5s atiende órdenes 'prueba-control' y NO órdenes de llamada.
 * Puro, sin node:*, sin vi.mock, sin importar route.ts. Usa { describe, it, expect } de vitest.
 */
import { describe, it, expect, beforeEach, vi, afterEach } from "vitest";
import { ActorBanco, type DepsActor, leerOrdenBanco, leerOrdenPruebaControl } from "../actor";
import type { RespuestaOrden } from "@/lib/control-remoto/orden";

const TABLETA = "aaaa0002-0000-4000-8000-000000000003";
const T0 = Date.parse("2026-11-14T03:00:00Z");
const HUELLA_DESTINO = "b".repeat(64);

function ordenLlamada(extra: Record<string, unknown> = {}) {
    return {
        v: 1,
        serie: "s20261114-0300",
        n: 1,
        escenario: "ble-video-2min",
        para: TABLETA,
        tipo: "video",
        medio: "sin-ip-desde-inicio",
        guion: [{ t_s: 120, quien: "mac", accion: "colgar" }],
        dur_s: 120,
        caduca: new Date(T0 + 120_000).toISOString(),
        ...extra,
    };
}

function ordenPrueba(extra: Record<string, unknown> = {}) {
    return {
        v: 1,
        tipo: "prueba-control",
        id: "prueba-ctrl-001",
        origen: "origen-test",
        destino: HUELLA_DESTINO,
        duracion_ms: 60_000,
        fuente: "auto",
        caduca_ms: T0 + 300_000,
        ...extra,
    };
}

function crearSesionMock(respuesta: RespuestaOrden) {
    return (origen: string) => ({
        orden: async (_nombre: string, _args?: unknown) => respuesta,
    });
}

function mundo(overrides: {
    orden?: unknown;
    sesionRespuesta?: RespuestaOrden;
    escribirResultado?: (id: string, resultado: { ok: boolean; motivo: string }) => Promise<void>;
    caducaMs?: number;
} = {}) {
    let reloj = T0;
    const marcas: string[] = [];
    const resultadosEscritos: Array<{ id: string; resultado: { ok: boolean; motivo: string } }> = [];

    const deps: DepsActor = {
        ahora: () => reloj,
        dormir: async (ms) => { reloj += ms; },
        leer: async () => ({ orden: overrides.orden ?? null, calma: null }),
        marcar: (d) => marcas.push(`banco ${d}`),
        tableta: () => ({
            orden: async (nombre) => {
                if (nombre === "leer-estado") {
                    return { tipo: "respuesta", nonce: "x", ok: true, motivo: "ok", resultado: { llamada: null } };
                }
                return { tipo: "respuesta", nonce: "x", ok: true, motivo: "ok" };
            },
        }),
        local: async () => {},
        escribirResultado: overrides.escribirResultado ?? (async (id, resultado) => {
            resultadosEscritos.push({ id, resultado });
        }),
        crearSesionHacia: overrides.sesionRespuesta ? crearSesionMock(overrides.sesionRespuesta) : undefined,
    };

    return { deps, marcas, resultadosEscritos, avanzar: (ms: number) => (reloj += ms) };
}

describe("sondeo ligero prueba-control SIN serie armada (PRU1128A)", () => {
    it("atiende una orden prueba-control aunque no haya serie armada", async () => {
        const m = mundo({
            orden: ordenPrueba(),
            sesionRespuesta: { tipo: "respuesta", nonce: "x", ok: true, motivo: "ok" },
        });
        const a = new ActorBanco(m.deps);
        // NO armamos serie: actor.armar() no se llama

        const resultado = await a.vuelta();
        expect(resultado).toBe("prueba-aceptada");
        expect(m.resultadosEscritos).toHaveLength(1);
        expect(m.resultadosEscritos[0].resultado).toEqual({ ok: true, motivo: "aceptada" });
        expect(m.marcas.some((x) => x.includes("inicio prueba"))).toBe(true);
        expect(m.marcas.some((x) => x.includes("prueba-control fin") && x.includes("ok=true"))).toBe(true);
    });

    it("NO atiende orden de llamada si no hay serie armada", async () => {
        const m = mundo({
            orden: ordenLlamada(),
        });
        const a = new ActorBanco(m.deps);
        // NO armamos serie

        const resultado = await a.vuelta();
        // Sin serie armada, el actor devuelve "apagado" para órdenes de llamada
        expect(resultado).toBe("apagado");
        expect(m.marcas).toEqual([]); // no hay marcas de llamada
    });

    it("ordena de llamada con serie armada sigue funcionando", async () => {
        const m = mundo({
            orden: ordenLlamada(),
            sesionRespuesta: { tipo: "respuesta", nonce: "x", ok: true, motivo: "ok", resultado: { llamada: null } },
        });
        const a = new ActorBanco(m.deps);
        a.armar(TABLETA); // SÍ armamos serie

        const resultado = await a.vuelta();
        expect(resultado).toBe("hecha");
        expect(m.marcas.some((x) => x.includes("armada"))).toBe(true);
        expect(m.marcas.some((x) => x.includes("inicio esc="))).toBe(true);
    });

    it("validación leerOrdenPruebaControl rechaza orden de llamada", () => {
        const ordenLlamadaInvalida = ordenLlamada();
        expect(leerOrdenPruebaControl(ordenLlamadaInvalida)).toBeNull();
    });

    it("validación leerOrdenBanco rechaza orden prueba-control", () => {
        const ordenPruebaInvalida = ordenPrueba();
        expect(leerOrdenBanco(ordenPruebaInvalida)).toBeNull();
    });
});