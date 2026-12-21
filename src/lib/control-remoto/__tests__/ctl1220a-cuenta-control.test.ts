// @vitest-environment jsdom
/**
 * CTL1220A · la prueba de control por «cuenta» (F4-MB-TB-cuenta, F4-MB-MX-cuenta).
 *
 * Caso real: la Mac manda `prueba-control` con `via: "cuenta"` y destino el id (UUID) de la tableta o de la Maggabox.
 * Antes, «cuenta» se traducía a la elección «por nodos» (solo relevo por OTRA neurona): con la Maggabox en la misma red
 * local nadie hace de relevo y la orden acababa en `medio-no-disponible` sin probar el canal de la cuenta. Ahora «cuenta»
 * usa el canal de la cuenta (`cuenta:<aparato>`, la malla que se señaliza por el servidor en tiempo real) y, si de verdad no
 * hay, dice POR QUÉ (`cuenta-sin-par` / `cuenta-sin-malla`). Y el forzado de la prueba vive solo en la prueba: no toca la
 * elección guardada de la persona.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CLAVE_MEDIO, planOrdenesCuenta, type ContextoMedio } from "../medio";
import { __fijarContexto, __olvidarMedio, eleccionActual, enlaceUltimaOrden, enviarOrdenPorMedio, forzarMedioDePrueba, instantaneaMedio } from "../medio-estado";
import { medioDeVia } from "../ejecutores";
import { palabrasMotivo } from "../palabras";
import type { CandidatoMedio } from "@/lib/mensajeria/medios/tipos";

const MAGGABOX = "9a543488-1c2d-4e5f-8a9b-0c1d2e3f4a5b";
const cand = (enlaceId: string, medio: CandidatoMedio["medio"], extra: Partial<CandidatoMedio> = {}): CandidatoMedio => ({ enlaceId, medio, etiqueta: enlaceId, abierto: true, llega: true, rttMs: null, ruta: null, ...extra });
const ctx = (c: CandidatoMedio[], extra: Partial<ContextoMedio> = {}): ContextoMedio => ({ candidatos: c, relevoPorNodo: false, hayTurn: true, wifiDirecto: null, mallaCuenta: true, ...extra });

// Maggabox en la MISMA red local: red local nativa + el canal de la cuenta (ruta medida: misma red) + el relé del servidor
// (que no llega: el control no tiene la identidad de relé del destino). Ningún relevo por otra neurona.
const LAN = cand("nativo:10.0.0.9", "local", { rttMs: 4 });
const CUENTA = cand("cuenta:5b0e7c1a-aaaa-4bbb-8ccc-000000000001", "wifi-local", { ruta: "misma-red-local", rttMs: 9 });
const RELE = cand("rele", "rele", { llega: false });

describe("CTL1220A · plan de órdenes por el canal de la cuenta (puro)", () => {
    it("usa solo los enlaces de la cuenta, aunque haya red local directa y ningún relevo", () => {
        const p = planOrdenesCuenta(ctx([LAN, CUENTA, RELE]));
        expect(p.motivo).toBeNull();
        expect(p.pasos.map((x) => x.enlaceId)).toEqual([CUENTA.enlaceId]);
    });
    it("sin enlace de la cuenta hacia ese aparato lo dice en concreto", () => {
        expect(planOrdenesCuenta(ctx([LAN, RELE]))).toEqual({ pasos: [], motivo: "cuenta-sin-par" });
        expect(planOrdenesCuenta(ctx([CUENTA].map((c) => ({ ...c, llega: false }))))).toEqual({ pasos: [], motivo: "cuenta-sin-par" });
    });
    it("sin la malla de la cuenta arrancada en este aparato, otro motivo", () => {
        expect(planOrdenesCuenta(ctx([LAN], { mallaCuenta: false }))).toEqual({ pasos: [], motivo: "cuenta-sin-malla" });
    });
    it("los motivos tienen palabras (no el genérico)", () => {
        for (const m of ["cuenta-sin-par", "cuenta-sin-malla", "cuenta-envio-fallido"]) {
            expect(palabrasMotivo(m)).not.toMatch(/medio elegido/);
            expect(palabrasMotivo(m)).toMatch(/cuenta/);
        }
    });
});

describe("CTL1220A · la vía «cuenta» de la orden", () => {
    it("se traduce al canal de la cuenta, no a «por nodos»", () => {
        expect(medioDeVia("cuenta")).toBe("cuenta");
        expect(medioDeVia("lan-tcp")).toBe("wifi-router");
        expect(medioDeVia("auto")).toBe("auto");
    });
});

describe("CTL1220A · orden forzada por la cuenta hacia la Maggabox (misma red local)", () => {
    beforeEach(() => {
        __olvidarMedio();
        window.localStorage.removeItem(CLAVE_MEDIO);
    });

    it("sale por el enlace de la cuenta, no acaba en medio-no-disponible y no toca la elección guardada", async () => {
        const enviarMensaje = vi.fn(async (_d: unknown) => ({ ok: true, confirmado: true, enlace: null, intentos: [], descartados: [] }));
        __fijarContexto(MAGGABOX, ctx([LAN, CUENTA, RELE]));
        const deshacer = forzarMedioDePrueba(MAGGABOX, "cuenta");
        const r = await enviarOrdenPorMedio({ enviarMensaje } as never, MAGGABOX, "control-neuronas", { x: 1 }, { sinRefrescar: true });
        expect(r).toEqual({ ok: true });
        expect(enviarMensaje).toHaveBeenCalledTimes(1);
        expect(enviarMensaje.mock.calls[0][0]).toEqual({ neuronDeviceId: MAGGABOX, enlaceId: CUENTA.enlaceId });
        expect(enlaceUltimaOrden(MAGGABOX)).toBe(CUENTA.enlaceId);
        expect(instantaneaMedio(MAGGABOX).ordenes.medio).toBe("red-local");
        // La prueba no guarda nada en las preferencias de la persona.
        expect(window.localStorage.getItem(CLAVE_MEDIO)).toBeNull();
        deshacer();
        expect(eleccionActual(MAGGABOX)).toBe("auto");
    });

    it("sin canal de la cuenta: primero intenta abrirlo y, si no, dice cuenta-sin-par (no sale por la red local a escondidas)", async () => {
        const enviarMensaje = vi.fn(async (_d: unknown) => ({ ok: true, confirmado: true, enlace: null, intentos: [], descartados: [] }));
        const prepararEnlaceCuenta = vi.fn(async () => ({ estado: "sin-respuesta", esperadoMs: 3000 }));
        __fijarContexto(MAGGABOX, ctx([LAN, RELE]));
        forzarMedioDePrueba(MAGGABOX, "cuenta");
        const r = await enviarOrdenPorMedio({ enviarMensaje, prepararEnlaceCuenta } as never, MAGGABOX, "c", {}, { sinRefrescar: true });
        expect(r).toEqual({ ok: false, motivo: "cuenta-sin-par" });
        expect(prepararEnlaceCuenta).toHaveBeenCalledWith(MAGGABOX, expect.any(Number));
        expect(enviarMensaje).not.toHaveBeenCalled();
    });

    it("si el enlace de la cuenta no acepta el envío lo dice (cuenta-envio-fallido)", async () => {
        const enviarMensaje = vi.fn(async (_d: unknown) => ({ ok: false, confirmado: false, enlace: null, intentos: [], descartados: [] }));
        __fijarContexto(MAGGABOX, ctx([CUENTA]));
        forzarMedioDePrueba(MAGGABOX, "cuenta");
        const r = await enviarOrdenPorMedio({ enviarMensaje } as never, MAGGABOX, "c", {}, { sinRefrescar: true });
        expect(r).toEqual({ ok: false, motivo: "cuenta-envio-fallido" });
    });

    it("un forzado de prueba de otro medio tampoco se guarda y se deshace", async () => {
        const deshacer = forzarMedioDePrueba(MAGGABOX, "wifi-router");
        expect(eleccionActual(MAGGABOX)).toBe("wifi-router");
        expect(window.localStorage.getItem(CLAVE_MEDIO)).toBeNull();
        deshacer();
        expect(eleccionActual(MAGGABOX)).toBe("auto");
    });
});
