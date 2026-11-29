// @vitest-environment jsdom
/**
 * PRU1128A · el actor REAL de `app.ts` pasa `escribirResultado` y devuelve el final de la prueba por
 * `POST /api/banco-llamadas`. Sin esa pieza, `vuelta()` acaba en «sin-escritura» y no hay POST.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const ORDEN = {
    v: 1,
    tipo: "prueba-control",
    id: "prueba-ctrl-001",
    origen: "origen-test",
    destino: "b".repeat(64),
    duracion_ms: 60_000,
    fuente: "auto",
    caduca_ms: Date.now() + 300_000,
};

interface Envio {
    cuerpo: { tipo?: string; id?: string; resultado?: { ok: boolean; motivo: string } };
}

let envios: Envio[] = [];
let detener: (() => void) | null = null;

beforeEach(() => {
    envios = [];
    vi.resetModules();
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: { method?: string; body?: string }) => {
        if (url !== "/api/banco-llamadas") return { ok: false, json: async () => ({}) };
        if (init?.method === "POST") {
            envios.push({ cuerpo: JSON.parse(init.body ?? "{}") });
            return { ok: true, json: async () => ({ ok: true }) };
        }
        return { ok: true, json: async () => ({ disponible: true, orden: ORDEN, calma: null }) };
    }));
});

afterEach(() => {
    detener?.();
    detener = null;
    vi.unstubAllGlobals();
});

describe("PRU1128A · crear() de app.ts escribe el resultado de la prueba", () => {
    it("vuelta() del actor real manda {tipo:'resultado-prueba', id, resultado} por POST", async () => {
        const m = await import("../app");
        detener = m.detenerSondeoPruebasParaPruebas;
        const actor = m.crearActorBanco({
            crearSesionHacia: () => ({ orden: async () => ({ tipo: "respuesta", nonce: "x", ok: true, motivo: "ok" }) }),
        });

        expect(await actor.vuelta()).toBe("prueba-aceptada");

        const escritura = envios.find((e) => e.cuerpo.tipo === "resultado-prueba");
        expect(escritura?.cuerpo).toEqual({ tipo: "resultado-prueba", id: "prueba-ctrl-001", resultado: { ok: true, motivo: "aceptada" } });
    });

    it("un rechazo del canal también deja su resultado (no se queda en «aceptada»)", async () => {
        const m = await import("../app");
        detener = m.detenerSondeoPruebasParaPruebas;
        const actor = m.crearActorBanco({
            crearSesionHacia: () => ({ orden: async () => ({ tipo: "respuesta", nonce: "x", ok: false, motivo: "sin-permiso" }) }),
        });

        expect(await actor.vuelta()).toBe("prueba-rechazada:sin-permiso");
        const escritura = envios.find((e) => e.cuerpo.tipo === "resultado-prueba");
        expect(escritura?.cuerpo.resultado).toEqual({ ok: false, motivo: "sin-permiso" });
    });
});
