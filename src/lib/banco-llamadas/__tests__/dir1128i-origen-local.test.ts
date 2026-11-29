/**
 * DIR1128I · Una orden `prueba-control` cuyo origen es ESTA neurona se ejecuta aquí mismo.
 *
 * Antes el actor abría siempre una sesión firmada hacia el origen: con el origen igual a la propia Mac la orden no tenía
 * a quién llegar y «esta Mac controla a X» nunca podía lanzarse. Y el destino admite ya el id de la neurona.
 */

import { describe, it, expect, vi } from "vitest";
import { ActorBanco, leerOrdenPruebaControl, type DepsActor } from "../actor";

const YO = "62d50afc-6354-414c-9835-028f525b9d4a";
const TABLETA = "e0b9faf2-b6d8-44c2-9d6c-a99f000178f7";
const T0 = 1_800_000_000_000;

function orden(extra: Record<string, unknown> = {}) {
    return { v: 1, tipo: "prueba-control", id: "p-dir1128i", origen: YO, destino: TABLETA, duracion_ms: 30_000, fuente: "auto", caduca_ms: T0 + 300_000, ...extra };
}

function mundo(o: Record<string, unknown>, cambios: Partial<DepsActor> = {}) {
    const escritos: Array<{ id: string; resultado: { ok: boolean; motivo: string } }> = [];
    const sesiones: string[] = [];
    const local = vi.fn(async () => ({ estado: "aceptada", id: "x" }) as unknown);
    const deps: DepsActor = {
        ahora: () => T0,
        dormir: async () => undefined,
        leer: async () => ({ orden: o, calma: null }),
        marcar: () => undefined,
        tableta: () => ({ orden: async () => ({ tipo: "respuesta", nonce: "x", ok: true, motivo: "ok" }) }),
        local,
        yo: () => YO,
        escribirResultado: async (id, resultado) => void escritos.push({ id, resultado }),
        crearSesionHacia: (origen) => {
            sesiones.push(origen);
            return { orden: async () => ({ tipo: "respuesta", nonce: "x", ok: true, motivo: "ok" }) };
        },
        ...cambios,
    };
    return { deps, escritos, sesiones, local };
}

describe("DIR1128I · leerOrdenPruebaControl", () => {
    it("acepta como destino el id de la neurona (y lo deja en minúsculas) o la huella de 64 hex", () => {
        expect(leerOrdenPruebaControl(orden())?.destino).toBe(TABLETA);
        expect(leerOrdenPruebaControl(orden({ destino: TABLETA.toUpperCase() }))?.destino).toBe(TABLETA);
        expect(leerOrdenPruebaControl(orden({ destino: "b".repeat(64) }))?.destino).toBe("b".repeat(64));
        expect(leerOrdenPruebaControl(orden({ destino: "Maggaboard" }))).toBeNull();
    });
});

describe("DIR1128I · origen = esta neurona", () => {
    it("ejecuta la prueba aquí (local) y no abre sesión hacia sí misma", async () => {
        const m = mundo(orden());
        expect(await new ActorBanco(m.deps).vuelta()).toBe("prueba-aceptada");
        expect(m.local).toHaveBeenCalledWith("prueba-control", { destino: TABLETA, duracionMs: 30_000, fuente: "auto" });
        expect(m.sesiones).toEqual([]);
        expect(m.escritos).toEqual([{ id: "p-dir1128i", resultado: { ok: true, motivo: "aceptada" } }]);
    });

    it("si aquí se rechaza (permiso apagado) el motivo llega al resultado", async () => {
        const m = mundo(orden(), { local: async () => { throw new Error("espera-permiso"); } });
        expect(await new ActorBanco(m.deps).vuelta()).toBe("prueba-rechazada:espera-permiso");
        expect(m.escritos[0].resultado).toEqual({ ok: false, motivo: "espera-permiso" });
    });

    it("con otro origen sigue yendo por la sesión firmada hacia esa neurona", async () => {
        const m = mundo(orden({ origen: TABLETA, destino: YO }));
        expect(await new ActorBanco(m.deps).vuelta()).toBe("prueba-aceptada");
        expect(m.sesiones).toEqual([TABLETA]);
        expect(m.local).not.toHaveBeenCalled();
    });

    it("sin saber quién soy (yo no inyectado) no se asume local", async () => {
        const m = mundo(orden(), { yo: undefined });
        await new ActorBanco(m.deps).vuelta();
        expect(m.sesiones).toEqual([YO]);
        expect(m.local).not.toHaveBeenCalled();
    });
});
