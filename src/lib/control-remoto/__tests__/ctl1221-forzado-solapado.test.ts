// @vitest-environment jsdom
/**
 * 1221 · forzados de prueba solapados y el enlace de la última orden.
 *  · Dos pruebas a la vez hacia el mismo aparato: cada una deshace SOLO su forzado, en cualquier orden, y al final no
 *    queda ninguno puesto (antes, deshacer la primera después de la segunda volvía a poner el forzado de la segunda).
 *  · El enlace de la última orden no se queda viejo: se borra al empezar un forzado y cuando un envío bueno no dice
 *    por qué enlace salió, para no informar «cuenta» cuando no se sabe.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CLAVE_MEDIO, type ContextoMedio } from "../medio";
import { __fijarContexto, __olvidarMedio, eleccionActual, enlaceUltimaOrden, enviarOrdenPorMedio, forzarMedioDePrueba } from "../medio-estado";
import type { CandidatoMedio } from "@/lib/mensajeria/medios/tipos";

const MAGGABOX = "9a543488-1c2d-4e5f-8a9b-0c1d2e3f4a5b";
const cand = (enlaceId: string, medio: CandidatoMedio["medio"], extra: Partial<CandidatoMedio> = {}): CandidatoMedio => ({ enlaceId, medio, etiqueta: enlaceId, abierto: true, llega: true, rttMs: null, ruta: null, ...extra });
const ctx = (c: CandidatoMedio[]): ContextoMedio => ({ candidatos: c, relevoPorNodo: false, hayTurn: true, wifiDirecto: null, mallaCuenta: true });
const CUENTA = cand("cuenta:5b0e7c1a-aaaa-4bbb-8ccc-000000000001", "wifi-local", { ruta: "misma-red-local", rttMs: 9 });

beforeEach(() => {
    __olvidarMedio();
    window.localStorage.removeItem(CLAVE_MEDIO);
});

describe("1221 · forzados de prueba solapados", () => {
    it("deshacer en el MISMO orden en que se pusieron deja el estado correcto", () => {
        const a = forzarMedioDePrueba(MAGGABOX, "wifi-router");
        const b = forzarMedioDePrueba(MAGGABOX, "cuenta");
        a();
        // Sigue la prueba b: su forzado manda.
        expect(eleccionActual(MAGGABOX)).toBe("auto"); // «cuenta» solo fuerza las órdenes
        b();
        expect(eleccionActual(MAGGABOX)).toBe("auto");
        // Ningún forzado queda puesto: un segundo forzado de wifi-router se nota y se quita.
        const c = forzarMedioDePrueba(MAGGABOX, "wifi-router");
        expect(eleccionActual(MAGGABOX)).toBe("wifi-router");
        c();
        expect(eleccionActual(MAGGABOX)).toBe("auto");
    });

    it("deshacer la primera mientras la segunda sigue no le quita su forzado; al deshacer la segunda no vuelve el de la primera", () => {
        const a = forzarMedioDePrueba(MAGGABOX, "wifi-router");
        const b = forzarMedioDePrueba(MAGGABOX, "nodos");
        a();
        expect(eleccionActual(MAGGABOX)).toBe("nodos");
        b();
        expect(eleccionActual(MAGGABOX)).toBe("auto");
    });

    it("en orden inverso también", () => {
        const a = forzarMedioDePrueba(MAGGABOX, "wifi-router");
        const b = forzarMedioDePrueba(MAGGABOX, "nodos");
        b();
        expect(eleccionActual(MAGGABOX)).toBe("wifi-router");
        a();
        expect(eleccionActual(MAGGABOX)).toBe("auto");
    });

    it("deshacer dos veces no quita el forzado de otra prueba", () => {
        const a = forzarMedioDePrueba(MAGGABOX, "wifi-router");
        a();
        const b = forzarMedioDePrueba(MAGGABOX, "nodos");
        a();
        expect(eleccionActual(MAGGABOX)).toBe("nodos");
        b();
        expect(eleccionActual(MAGGABOX)).toBe("auto");
    });

    it("con la prueba «cuenta» encima de otra, la orden sale por la cuenta", async () => {
        const enviarMensaje = vi.fn(async (_d: unknown) => ({ ok: true, confirmado: true, enlace: null, intentos: [], descartados: [] }));
        __fijarContexto(MAGGABOX, ctx([CUENTA]));
        const a = forzarMedioDePrueba(MAGGABOX, "wifi-router");
        const b = forzarMedioDePrueba(MAGGABOX, "cuenta");
        await enviarOrdenPorMedio({ enviarMensaje } as never, MAGGABOX, "c", {}, { sinRefrescar: true });
        expect(enviarMensaje.mock.calls[0][0]).toEqual({ neuronDeviceId: MAGGABOX, enlaceId: CUENTA.enlaceId });
        a();
        b();
    });
});

describe("1221 · el enlace de la última orden no se queda viejo", () => {
    it("se borra al empezar un forzado", async () => {
        const enviarMensaje = vi.fn(async (_d: unknown) => ({ ok: true, confirmado: true, enlace: null, intentos: [], descartados: [] }));
        __fijarContexto(MAGGABOX, ctx([CUENTA]));
        const a = forzarMedioDePrueba(MAGGABOX, "cuenta");
        await enviarOrdenPorMedio({ enviarMensaje } as never, MAGGABOX, "c", {}, { sinRefrescar: true });
        expect(enlaceUltimaOrden(MAGGABOX)).toBe(CUENTA.enlaceId);
        a();
        const b = forzarMedioDePrueba(MAGGABOX, "auto");
        expect(enlaceUltimaOrden(MAGGABOX)).toBeNull();
        b();
    });

    it("un envío bueno en «auto» que no dice su enlace lo deja sin saber (no repite «cuenta»)", async () => {
        const porCuenta = vi.fn(async (_d: unknown) => ({ ok: true, confirmado: true, enlace: null, intentos: [], descartados: [] }));
        __fijarContexto(MAGGABOX, ctx([CUENTA]));
        const a = forzarMedioDePrueba(MAGGABOX, "cuenta");
        await enviarOrdenPorMedio({ enviarMensaje: porCuenta } as never, MAGGABOX, "c", {}, { sinRefrescar: true });
        a();
        expect(enlaceUltimaOrden(MAGGABOX)).toBe(CUENTA.enlaceId);
        // Sin forzado (auto) y el transporte no dice por dónde salió.
        const sinEnlace = vi.fn(async (_d: unknown) => ({ ok: true, confirmado: true, enlace: null, intentos: [], descartados: [] }));
        const r = await enviarOrdenPorMedio({ enviarMensaje: sinEnlace } as never, MAGGABOX, "c", {}, { sinRefrescar: true });
        expect(r.ok).toBe(true);
        expect(enlaceUltimaOrden(MAGGABOX)).toBeNull();
    });
});
